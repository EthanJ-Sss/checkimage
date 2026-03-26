#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
协作版图片评审工具自动部署脚本。

使用方法（PowerShell）：
  $env:DEPLOY_PASSWORD="你的密码"
  py auto_deploy.py

也支持临时指定端口：
  py auto_deploy.py 4191
"""

from __future__ import annotations

import io
import os
import posixpath
import sys
from pathlib import Path

import paramiko


if sys.platform == "win32":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")


SERVER = "43.173.170.5"
PORT = 22
USERNAME = "ubuntu"
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")
REMOTE_PATH = "/var/www/checkimage"
REMOTE_DATA_DIR = "/var/lib/checkimage"
REMOTE_REVIEW_FILE = f"{REMOTE_DATA_DIR}/reviews.json"
WEB_PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4191
SERVICE_NAME = "checkimage"
LOCAL_ITEMS = ["index.html", "styles.css", "src", "server.js", "imageList"]


def require_password() -> str:
    if PASSWORD:
        return PASSWORD

    raise SystemExit("未设置 DEPLOY_PASSWORD 环境变量。")


def run_command(ssh: paramiko.SSHClient, command: str, *, sudo: bool = False) -> tuple[int, str, str]:
    if sudo:
        command = f"sudo -S -p '' {command}"

    stdin, stdout, stderr = ssh.exec_command(command)

    if sudo:
        stdin.write(require_password() + "\n")
        stdin.flush()

    exit_code = stdout.channel.recv_exit_status()
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    return exit_code, out, err


def ensure_remote_dir(sftp: paramiko.SFTPClient, remote_dir: str) -> None:
    parts = remote_dir.strip("/").split("/")
    current = ""
    for part in parts:
        current = f"{current}/{part}"
        try:
            sftp.stat(current)
        except OSError:
            sftp.mkdir(current)


def upload_path(sftp: paramiko.SFTPClient, local_path: Path, remote_path: str) -> None:
    if local_path.is_dir():
        ensure_remote_dir(sftp, remote_path)
        for child in local_path.iterdir():
            upload_path(sftp, child, posixpath.join(remote_path, child.name))
        return

    parent = posixpath.dirname(remote_path)
    if parent:
        ensure_remote_dir(sftp, parent)

    print(f"  上传: {local_path}")
    sftp.put(str(local_path), remote_path)


def build_service_content(node_path: str) -> str:
    return f"""[Unit]
Description={SERVICE_NAME} collaborative image review service
After=network.target

[Service]
Type=simple
User={USERNAME}
WorkingDirectory={REMOTE_PATH}
Environment=PORT={WEB_PORT}
Environment=REVIEW_DATA_FILE={REMOTE_REVIEW_FILE}
ExecStart={node_path} server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
"""


def main() -> int:
    require_password()

    workspace = Path(__file__).resolve().parent
    missing = [item for item in LOCAL_ITEMS if not (workspace / item).exists()]
    if missing:
        print(f"缺少待部署文件: {', '.join(missing)}")
        return 1

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    try:
        print("=" * 60)
        print("开始部署 checkimage")
        print("=" * 60)
        print(f"服务器: {SERVER}")
        print(f"远程目录: {REMOTE_PATH}")
        print(f"服务端口: {WEB_PORT}")

        print("\n连接服务器...")
        ssh.connect(SERVER, PORT, USERNAME, require_password(), timeout=30)
        print("[OK] SSH 连接成功")

        print("\n准备远程目录...")
        for command in [
            f"mkdir -p {REMOTE_PATH}",
            f"mkdir -p {REMOTE_DATA_DIR}",
            f"chown -R {USERNAME}:{USERNAME} {REMOTE_PATH}",
            f"chown -R {USERNAME}:{USERNAME} {REMOTE_DATA_DIR}",
        ]:
            code, out, err = run_command(ssh, command, sudo=True)
            if code != 0:
                raise RuntimeError(f"执行失败: {command}\n{out}{err}")
        print("[OK] 远程目录已准备")

        print("\n清理旧文件...")
        code, out, err = run_command(ssh, f"rm -rf {REMOTE_PATH}/*")
        if code != 0:
            raise RuntimeError(f"清理旧文件失败\n{out}{err}")
        print("[OK] 已清理")

        print("\n上传站点文件...")
        sftp = ssh.open_sftp()
        try:
            ensure_remote_dir(sftp, REMOTE_PATH)
            for item in LOCAL_ITEMS:
                upload_path(sftp, workspace / item, posixpath.join(REMOTE_PATH, item))
        finally:
            sftp.close()
        print("[OK] 文件上传完成")

        print("\n检查 node ...")
        code, out, err = run_command(ssh, "which node")
        node_path = out.strip()
        if code != 0 or not node_path:
            raise RuntimeError(f"服务器未安装 node\n{out}{err}")
        print(f"[OK] node 路径: {node_path}")

        print("\n开放防火墙端口...")
        run_command(ssh, f"ufw allow {WEB_PORT}/tcp", sudo=True)

        print("\n写入 systemd 服务...")
        service_content = build_service_content(node_path)
        remote_tmp_service = f"/tmp/{SERVICE_NAME}.service"
        sftp = ssh.open_sftp()
        try:
            with sftp.file(remote_tmp_service, "w") as file_handle:
                file_handle.write(service_content)
        finally:
            sftp.close()

        systemd_commands = [
            f"mv {remote_tmp_service} /etc/systemd/system/{SERVICE_NAME}.service",
            "systemctl daemon-reload",
            f"systemctl enable {SERVICE_NAME}",
            f"systemctl restart {SERVICE_NAME}",
        ]
        for command in systemd_commands:
            code, out, err = run_command(ssh, command, sudo=True)
            if code != 0:
                raise RuntimeError(f"systemd 配置失败: {command}\n{out}{err}")

        print("[OK] systemd 服务已配置")

        print("\n验证服务状态...")
        code, out, err = run_command(
            ssh,
            f"systemctl status {SERVICE_NAME} --no-pager",
            sudo=True,
        )
        if code != 0:
            raise RuntimeError(f"服务状态异常\n{out}{err}")
        print(out)

        code, out, err = run_command(ssh, f"ss -tlnp | grep {WEB_PORT}")
        if code != 0:
            raise RuntimeError(f"端口 {WEB_PORT} 未监听\n{out}{err}")
        print("[OK] 端口监听正常")

        print("\n部署完成")
        print(f"访问地址: http://{SERVER}:{WEB_PORT}")
        return 0
    except Exception as exc:  # noqa: BLE001
        print(f"\n部署失败: {exc}")
        return 1
    finally:
        ssh.close()


if __name__ == "__main__":
    raise SystemExit(main())
