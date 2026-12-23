export NODE_NO_WARNINGS=1 PGHOST=$(docker inspect -f "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}" cloud-sync-x06) PGPORT=5432
