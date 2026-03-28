import requests, pprint
BASE='http://localhost:5000'
# login
r = requests.post(BASE + '/api/auth/login', json={'username':'bob_sock','password':'password123'})
print('login', r.status_code)
if r.status_code!=200:
    print(r.text)
    raise SystemExit(1)
t = r.json()['access_token']
res = requests.post(BASE + '/api/quantum/eve/demo/92/test-emit', headers={'Authorization':f'Bearer {t}'})
print('test-emit status', res.status_code)
try:
    pprint.pprint(res.json())
except Exception:
    print(res.text)
