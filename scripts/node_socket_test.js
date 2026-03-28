const axios = require('axios');
const io = require('socket.io-client');

const BASE = 'http://localhost:5000';

async function regOrLogin(username, password, email) {
  try {
    const r = await axios.post(`${BASE}/api/auth/register`, { username, email, password }, { timeout: 20000 });
    if (r.status === 201) return r.data.access_token;
  } catch (err) {
    // Ignore register failure and try login on 400/409
  }
  const r2 = await axios.post(`${BASE}/api/auth/login`, { username, password }, { timeout: 20000 });
  return r2.data.access_token;
}

function wait(ms){return new Promise(r=>setTimeout(r,ms));}

async function main(){
  console.log('Node Socket.IO test starting');
  const aliceToken = await regOrLogin('alice_node','password123','alice_node@quantum.test').catch(e=>{console.error('alice reg/login failed',e);process.exit(1)});
  const bobToken = await regOrLogin('bob_node','password123','bob_node@quantum.test').catch(e=>{console.error('bob reg/login failed',e);process.exit(1)});
  const eveToken = await regOrLogin('eve_node','password123','eve_node@quantum.test').catch(e=>{console.error('eve reg/login failed',e);process.exit(1)});

  // Start session as Alice
  const start = await axios.post(`${BASE}/api/quantum/eve/demo/start`, { role: 'alice', interception_rate: 0.5 }, { headers: { Authorization: `Bearer ${aliceToken}` }, timeout: 30000 });
  const s = start.data; console.log('Started session', s.session_id, s.session_code);
  const sessionId = s.session_id;

  // Join bob and eve
  await axios.post(`${BASE}/api/quantum/eve/demo/join`, { session_code: s.session_code, role: 'bob' }, { headers: { Authorization: `Bearer ${bobToken}` }, timeout: 30000 });
  await axios.post(`${BASE}/api/quantum/eve/demo/join`, { session_code: s.session_code, role: 'eve' }, { headers: { Authorization: `Bearer ${eveToken}` }, timeout: 30000 });

  // Setup socket client for Bob
  const socket = io(BASE, {
    auth: { token: bobToken },
    transports: ['polling','websocket'],
    reconnectionAttempts: 3,
    timeout: 10000
  });

  const received = [];
  const add = (name,p)=>{ received.push({name,p}); console.log('RECV',name,p); };

  socket.on('connect', ()=>{
    console.log('socket connect, id=', socket.id);
    socket.emit('join_eve_session', { session_id: sessionId });
  });
  socket.on('connected', p=>add('connected',p));
  socket.on('eve_session_joined', p=>add('eve_session_joined',p));
  socket.on('test_direct_emit', p=>add('test_direct_emit',p));
  socket.on('test_room_emit', p=>add('test_room_emit',p));
  socket.on('test_session_emit', p=>add('test_session_emit',p));
  socket.on('test_broadcast_all', p=>add('test_broadcast_all',p));
  socket.on('test_broadcast', p=>add('test_broadcast',p));
  socket.on('test_eve_event', p=>add('test_eve_event',p));
  socket.on('eve_demo_participant_joined', p=>add('eve_demo_participant_joined',p));
  socket.on('eve_demo_state', p=>add('eve_demo_state',p));
  socket.on('demo_step_changed', p=>add('demo_step_changed',p));
  socket.on('demo_event', p=>add('demo_event',p));
  socket.on('demo_control', p=>add('demo_control',p));
  socket.on('demo_diagnostic', p=>add('demo_diagnostic',p));

  socket.on('connect_error', (e)=>{ console.error('connect_error', e); });

  // wait a bit for join to complete
  await wait(1000);

  // Trigger test emit
  try{
    const resp = await axios.post(`${BASE}/api/quantum/eve/demo/${sessionId}/test-emit`, {}, { headers: { Authorization: `Bearer ${bobToken}` }, timeout: 10000 });
    console.log('test-emit status', resp.status, resp.data);
  }catch(e){ console.error('test-emit failed', e.response ? e.response.data : e.message); }

  // Run demo via HTTP to produce eve_demo_state events
  console.log('Starting run via HTTP...');
  await axios.post(`${BASE}/api/quantum/eve/demo/${sessionId}/run`, { interception_rate: 0.5, key_length: 128, channel_noise: 0.02 }, { headers: { Authorization: `Bearer ${aliceToken}` }, timeout: 120000 }).catch(e=>{ console.error('run failed', e.response ? e.response.data : e.message); });

  // Wait up to 60s to observe events
  const deadline = Date.now() + 60000;
  while(Date.now() < deadline){
    if(received.find(x=>x.name==='eve_demo_state' && x.p && x.p.status==='completed')) break;
    await wait(200);
  }

  console.log('Received events summary:', received.map(r=>r.name));
  socket.disconnect();
  if(received.find(x=>x.name==='eve_demo_state' && x.p && x.p.status==='completed')){
    console.log('SUCCESS: received completed eve_demo_state'); process.exit(0);
  } else {
    console.error('FAIL: did not receive completed eve_demo_state'); process.exit(2);
  }
}

main();
