#!/bin/zsh
cd -- "${0:A:h}"
python3 service_status.py
read "?按回车关闭"
