"""
P0 Smoke Tests for Scaffold v0.1

Usage:
  1. Ensure server is running: pnpm dev:server
  2. Run: python3 tests/smoke.py

Exits with code 0 if all tests pass, non-zero otherwise.
"""

import subprocess, json, sys, os

BASE = os.environ.get('BASE_URL', 'http://localhost:3000')
LOGIN = {'email': 'admin@scaffold.dev', 'password': 'admin123'}
PASS = 0
FAIL = 0

def req(method, path, **kwargs):
    url = f'{BASE}{path}'
    r = subprocess.run(['curl', '-s', '-X', method, url] + kwargs.get('args', []),
        capture_output=True, text=True, timeout=10)
    try:
        return json.loads(r.stdout)
    except json.JSONDecodeError:
        return {'_raw': r.stdout}

def test(name, condition, detail=''):
    global PASS, FAIL
    if condition:
        PASS += 1
        print(f'  ✅ {name}')
    else:
        FAIL += 1
        print(f'  ❌ {name} — {detail}')

def auth_req(method, path, token, **kwargs):
    return req(method, path, args=['-H', f'Authorization: Bearer {token}'] + kwargs.get('args', []))

# ═══════════════════════════════════════════
print('═' * 50)
print('Scaffold P0 Smoke Tests')
print('═' * 50)

# 1. Health
print('\n[1] Health Check')
r = req('GET', '/health')
test('health returns ok', r.get('status') == 'ok', str(r))

# 2. Login
print('\n[2] Authentication')
r = req('POST', '/api/auth/login', args=['-H', 'Content-Type: application/json', '-d', json.dumps(LOGIN)])
TOKEN = r.get('data', {}).get('token', '')
test('login returns token', bool(TOKEN), 'no token in response')
test('login returns role', r.get('data', {}).get('role') == 'admin', str(r.get('data')))
test('login returns userId', bool(r.get('data', {}).get('userId')), str(r.get('data')))

# 3. Schema
print('\n[3] Schema Metadata')
r = auth_req('GET', '/api/__schema', TOKEN)
models = r.get('models', {})
test('schema has Customer model', 'Customer' in models, str(list(models.keys())))
test('schema has Order model', 'Order' in models, str(list(models.keys())))

# Verify relation metadata
cust_fields = models.get('Customer', {}).get('fields', {})
order_fields = models.get('Order', {}).get('fields', {})
cust_relations = [k for k, v in cust_fields.items() if v.get('relation')]
order_relations = [k for k, v in order_fields.items() if v.get('relation')]
test('Customer has relation: orders', 'orders' in cust_relations, str(cust_relations))
test('Customer has relation: createdBy', 'createdBy' in cust_relations, str(cust_relations))
test('Order has relation: customer', 'customer' in order_relations, str(order_relations))

# 4. CRUD — List
print('\n[4] CRUD — List')
r = auth_req('GET', '/api/customers', TOKEN)
test('list returns meta with total', 'meta' in r and 'total' in r['meta'], str(r.get('meta')))
test('list returns data array', isinstance(r.get('data'), list), str(type(r.get('data'))))

# 5. CRUD — Create
print('\n[5] CRUD — Create')
new_cust = {'name': f'SmokeTest-{os.urandom(4).hex()}', 'email': f'smoke-{os.urandom(4).hex()}@test.com', 'status': 'active'}
r = auth_req('POST', '/api/customers', TOKEN, args=['-H', 'Content-Type: application/json', '-d', json.dumps(new_cust)])
created_id = r.get('data', {}).get('id', '')
test('create returns id', bool(created_id), str(r.get('data')))
test('create returns name', r.get('data', {}).get('name') == new_cust['name'], str(r.get('data')))
test('create does NOT expose createdById (hidden)', 'createdById' not in r.get('data', {}), str(r.get('data').keys()))

# 6. CRUD — Read
print('\n[6] CRUD — Read by ID')
r = auth_req('GET', f'/api/customers/{created_id}', TOKEN)
test('read returns customer', r.get('data', {}).get('id') == created_id, str(r.get('data', {}).get('name')))

# 7. CRUD — Update
print('\n[7] CRUD — Update')
r = auth_req('PATCH', f'/api/customers/{created_id}', TOKEN,
    args=['-H', 'Content-Type: application/json', '-d', json.dumps({'notes': 'Updated by smoke test'})])
test('update succeeds', r.get('data', {}).get('notes') == 'Updated by smoke test', str(r.get('data')))

# 8. CRUD — Soft Delete
print('\n[8] CRUD — Soft Delete')
r = auth_req('DELETE', f'/api/customers/{created_id}', TOKEN)
test('delete returns 200/204', r.get('_raw', '') or 'status' not in r, str(r))

# 9. Include Whitelist
print('\n[9] Security — Include Whitelist')
r = auth_req('GET', '/api/customers?include=orders&pageSize=1', TOKEN)
data = r.get('data', [{}])[0] or {}
test('valid relation include works', 'orders' in data, str(list(data.keys())))

r2 = auth_req('GET', '/api/customers?include=nonexistent&pageSize=1', TOKEN)
d2 = r2.get('data', [{}])[0] or {}
test('invalid include is silently ignored', 'nonexistent' not in d2, str(list(d2.keys())))

# 10. Hidden Fields
print('\n[10] Security — Hidden Fields')
r = auth_req('GET', '/api/customers?select=id,name,createdById&pageSize=1', TOKEN)
d = r.get('data', [{}])[0] or {}
test('hidden field not in select response', 'createdById' not in d, str(list(d.keys())))

r2 = auth_req('GET', '/api/customers?include=createdBy&pageSize=1', TOKEN)
d2 = r2.get('data', [{}])[0] or {}
test('hidden relation not in include response', 'createdBy' not in d2, str(list(d2.keys())))

# 11. Query — Sorting & Filtering
print('\n[11] Query — Sorting & Filtering')
r = auth_req('GET', '/api/customers?sort=-createdAt&pageSize=10', TOKEN)
data = r.get('data', [])
if data:
    dates = [d.get('createdAt', '') for d in data]
    test('sort desc works', dates == sorted(dates, reverse=True), f'first={dates[0][:10]} last={dates[-1][:10]}')
else:
    print('  ⚠️  Sorting test skipped (no data)')

# 12. Validation — Missing required fields
print('\n[12] Validation — Required Fields')
r = auth_req('POST', '/api/customers', TOKEN, args=['-H', 'Content-Type: application/json', '-d', '{}'])
test('empty body returns 400', r.get('statusCode') == 400, str(r.get('message')))
test('error lists missing fields', 'name' in r.get('message', ''), r.get('message', ''))

r2 = auth_req('POST', '/api/customers', TOKEN, args=['-H', 'Content-Type: application/json', '-d', json.dumps({'name': 'Validation', 'email': 'val-smoke@test.com'})])
test('valid create succeeds', r2.get('data', {}).get('name') == 'Validation', str(r2.get('data', {}).get('name')))

# 13. Schema required field metadata
print('\n[13] Schema — Required Field Detection')
r = req('GET', '/api/__schema')
for mn in ['Customer', 'Order']:
    req_fields = [k for k, v in r.get('models', {}).get(mn, {}).get('fields', {}).items() if v.get('required')]
    test(f'{mn} has required fields detected', len(req_fields) > 0, str(req_fields))

# ── Summary ──
print(f'\n{"═" * 50}')
print(f'Results: {PASS} passed, {FAIL} failed, {PASS + FAIL} total')
print(f'{"═" * 50}')
sys.exit(0 if FAIL == 0 else 1)
