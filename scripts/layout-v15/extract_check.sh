#!/bin/sh
# 모듈 스크립트만 뽑아 문법 검사
python3 - <<'PY'
import io
s=io.open('village-s0.html',encoding='utf-8').read()
start=s.index('<script type="module">\n')+len('<script type="module">\n')
end=s.index('\n</script>',start)
io.open('/tmp/v.mjs','w',encoding='utf-8').write(s[start:end])
PY
/workspace/.tools/node-v20.18.1-linux-x64/bin/node --check /tmp/v.mjs && echo SYNTAX_OK
