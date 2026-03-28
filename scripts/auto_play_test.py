import requests, time, json
BASE='http://localhost:5000'

def reg_or_login(u,p,e):
    r=requests.post(f'{BASE}/api/auth/register', json={'username':u,'email':e,'password':p})
    if r.status_code==201:
        return r.json()['access_token']
    r2=requests.post(f'{BASE}/api/auth/login', json={'username':u,'password':p}); r2.raise_for_status(); return r2.json()['access_token']

if __name__ == '__main__':
    # Use existing demo users if available (created by test scripts)
    try_usernames = [('alice_demo','password123','alice_demo@quantum.test'),
                     ('alice_sock','password123','alice_sock@quantum.test'),
                     ('auto_alice','password123','auto_alice@test')]
    alice_token=None
    for u,p,e in try_usernames:
        try:
            alice_token=reg_or_login(u,p,e)
            print('using',u)
            break
        except Exception:
            continue
    if not alice_token:
        alice_token=reg_or_login('auto_alice','password123','auto_alice@test')

    # Try to login bob/eve similarly
    bob_token=None
    for u,p,e in [('bob_demo','password123','bob_demo@quantum.test'),('bob_sock','password123','bob_sock@quantum.test'),('auto_bob','password123','auto_bob@test')]:
        try:
            bob_token=reg_or_login(u,p,e); break
        except Exception:
            continue
    if not bob_token: bob_token=reg_or_login('auto_bob','password123','auto_bob@test')

    eve_token=None
    for u,p,e in [('eve_demo','password123','eve_demo@quantum.test'),('eve_sock','password123','eve_sock@quantum.test'),('auto_eve','password123','auto_eve@test')]:
        try:
            eve_token=reg_or_login(u,p,e); break
        except Exception:
            continue
    if not eve_token: eve_token=reg_or_login('auto_eve','password123','auto_eve@test')
    print('tokens ready')

    h={'Authorization':f'Bearer {alice_token}'}
    # start session
    r=requests.post(f'{BASE}/api/quantum/eve/demo/start', json={'role':'alice','interception_rate':0.5}, headers=h); r.raise_for_status(); s=r.json()
    sid=s['session_id']; code=s['session_code']
    print('started',sid,code)
    # join bob and eve
    requests.post(f'{BASE}/api/quantum/eve/demo/join', json={'session_code':code,'role':'bob'}, headers={'Authorization':f'Bearer {bob_token}'}).raise_for_status()
    requests.post(f'{BASE}/api/quantum/eve/demo/join', json={'session_code':code,'role':'eve'}, headers={'Authorization':f'Bearer {eve_token}'}).raise_for_status()
    print('joined')
    # run demo
    requests.post(f'{BASE}/api/quantum/eve/demo/{sid}/run', json={'interception_rate':0.5,'key_length':64,'channel_noise':0.02}, headers=h, timeout=120).raise_for_status()
    print('run requested')
    # wait a sec and fetch timeline (builds and caches)
    time.sleep(1)
    rt=requests.get(f'{BASE}/api/quantum/eve/demo/{sid}/timeline', headers=h)
    print('timeline status', rt.status_code)
    print('total_steps', rt.json().get('total_steps'))
    # start auto_play
    rc=requests.post(f'{BASE}/api/quantum/eve/demo/{sid}/control', json={'action':'auto_play','interval_ms':500}, headers=h)
    print('control response', rc.status_code, rc.json())
