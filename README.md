# EverythingPath development host tools

The host owns memory reservations, disk budgets, admission and process outcomes. Run `bash check.sh` with the app installed at `../everythingpath` or set `EP_APP_DIR` to its absolute path. Two tests check the installed Vitest reporters and test globs against the application. Fixtures use temporary directories outside the checkout.

Changes here do not install or replace the running host's tools. Keep the shared host installation and its reservation state untouched during development. The browser runner, code generation, file selection and reader pins stay with the application.
