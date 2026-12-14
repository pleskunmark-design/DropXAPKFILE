@echo off
echo Installing dependencies...
call npm install
echo Building EXE...
call npm run build
echo.
echo DONE! Your file: dist\DropX.exe
pause
