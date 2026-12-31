#!/bin/bash
BASE=https://rota-de-embarque.paulodeustsch.workers.dev
echo "== Headers =="; curl -s -I $BASE/ | grep -iE "strict-transport|content-security|x-content|x-frame|referrer"
echo "== me sem cookie (401) =="; curl -s -o /dev/null -w "%{http_code}\n" $BASE/api/auth/me
echo "== state sem cookie (401) =="; curl -s -o /dev/null -w "%{http_code}\n" $BASE/api/state
echo "== login invalido (401) =="; curl -s -o /dev/null -w "%{http_code}\n" -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"email":"x@x.com","password":"errada"}'
echo "== login valido + cookie =="; curl -s -i -c /tmp/ck-audit.txt -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d "{\"email\":\"paulodeustsch@gmail.com\",\"password\":\"$ADM_PASS\"}" | grep -iE "set-cookie|HTTP/"
echo "== me com cookie (200) =="; curl -s -o /dev/null -w "%{http_code}\n" -b /tmp/ck-audit.txt $BASE/api/auth/me
echo "== logout + me depois (401) =="; curl -s -o /dev/null -w "%{http_code}\n" -b /tmp/ck-audit.txt -X POST $BASE/api/auth/logout; curl -s -o /dev/null -w "%{http_code}\n" -b /tmp/ck-audit.txt $BASE/api/auth/me
echo "== localStorage no index =="; curl -s $BASE/ | grep -c "localStorage\|sessionStorage" || true
