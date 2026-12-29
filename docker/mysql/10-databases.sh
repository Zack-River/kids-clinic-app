#!/bin/sh
# Runs once, on an empty volume: databases for tests and for writing migrations.
mysql -uroot -p"$MYSQL_ROOT_PASSWORD" <<SQL
CREATE DATABASE IF NOT EXISTS clinic_test;
CREATE DATABASE IF NOT EXISTS clinic_shadow;
GRANT ALL ON \`clinic\_test\`.* TO '$MYSQL_USER'@'%';
GRANT ALL ON \`clinic\_shadow\`.* TO '$MYSQL_USER'@'%';
SQL
