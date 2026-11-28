@echo off
rem Windows launcher for the FoxyProxy Xray native messaging host
where py >nul 2>nul
if %errorlevel%==0 (py -3 -u "%~dp0foxyproxy_xray.py" %*) else (python -u "%~dp0foxyproxy_xray.py" %*)
