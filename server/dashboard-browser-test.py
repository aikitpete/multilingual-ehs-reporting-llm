#!/usr/bin/env python3
"""Headless-browser checks for site/manager.html and site/government.html.

Starts server/server.js (ADMIN_SECRET set, random per run) and a static server
for site/. The dashboards' hardcoded tunnel host is routed to the local server.
Other external requests (CDN scripts, fonts) are aborted, so console errors
from those are ignored and reported separately.

Checks:
  - no console errors or uncaught exceptions on either page
  - without a secret: worker language is not shown for a public report
  - sign-in box stores the secret in sessionStorage, not localStorage
  - secret in localStorage (older setup): admin actions work (delete, AI-report save)
  - hostile <img onerror>/<script> in a report note is not executed

Requires: pip install playwright && python3 -m playwright install --with-deps chromium
Usage:    python3 server/dashboard-browser-test.py
"""
import json
import os
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_PORT = 4301
SITE_PORT = 4302
API = f'http://localhost:{API_PORT}'
SITE = f'http://localhost:{SITE_PORT}'
TUNNEL = 'https://teacher-achieved-encyclopedia-precipitation.trycloudflare.com'
SECRET = secrets.token_hex(12)
KEY = 'anjeontok-admin-secret'
CDN_NOTE = 'external CDN/font request blocked by test (no internet in sandbox)'

failures = []
results = []


def check(name, cond, detail=''):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + (('  [' + str(detail) + ']') if detail and not cond else ''))
    if not cond:
        failures.append(name)


def wait_http(url, timeout=15):
    end = time.time() + timeout
    while time.time() < end:
        try:
            urllib.request.urlopen(url, timeout=2)
            return
        except urllib.error.HTTPError:
            return
        except Exception:
            time.sleep(0.2)
    raise SystemExit('server not up: ' + url)


def api_call(method, path, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method, headers=dict({'Content-Type': 'application/json'}, **(headers or {})))
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        return e.code, None


SAMPLE = {'category': 'electrical', 'severity': 'high', 'location': 'B1 storage', 'lang': 'vi', 'langLabel': 'Tiếng Việt', 'note': 'LANGPROBE report'}
HOSTILE = {'category': 'fire', 'severity': 'medium', 'location': 'Dock', 'lang': 'uz', 'langLabel': "O'zbek",
           'note': 'XSSPROBE <img src=x onerror="window.__pwn=1"><script>window.__pwn=2</script>'}


def route_handler(route, request):
    url = request.url
    if url.startswith(TUNNEL):
        path = url[len(TUNNEL):]
        headers = {k: v for k, v in request.headers.items() if k.lower() in ('content-type', 'x-admin-secret', 'idempotency-key')}
        data = request.post_data_buffer
        req = urllib.request.Request(API + path, data=data, method=request.method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=8) as r:
                status, body = r.status, r.read()
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read()
        route.fulfill(status=status, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
                                              'Access-Control-Allow-Headers': 'Content-Type, x-admin-secret, Idempotency-Key',
                                              'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'}, body=body)
    elif url.startswith(SITE):
        route.continue_()
    else:
        route.abort()


def open_page(context, name):
    page = context.new_page()
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text
            and 'Failed to load resource' not in m.text else None)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.goto(f'{SITE}/{name}', wait_until='domcontentloaded')
    page.wait_for_timeout(2500)
    return page, errors


def row_probe(page, note):
    return page.evaluate('''(note) => {
      const rows = Array.from(document.querySelectorAll('#reports-table tr[data-report-id]'));
      const row = rows.find(r => r.textContent.indexOf(note) !== -1);
      return row ? {found: true, lang: row.getAttribute('data-lang'), text: row.textContent, id: row.getAttribute('data-report-id')} : {found: false};
    }''', note)


def run():
    srv = subprocess.Popen(['node', os.path.join(ROOT, 'server', 'server.js')], cwd=ROOT,
                           env=dict(os.environ, PORT=str(API_PORT), ADMIN_SECRET=SECRET, DEMO_OPEN=''),
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    site = subprocess.Popen([sys.executable, '-m', 'http.server', str(SITE_PORT), '--bind', '127.0.0.1', '--directory', os.path.join(ROOT, 'site')],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_http(API + '/reports/count')
        wait_http(SITE + '/manager.html')
        api_call('POST', '/reports', SAMPLE)
        api_call('POST', '/reports', HOSTILE)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            # --- 1. Manager, no secret: language hidden, box shown, no errors, no script run.
            ctx = browser.new_context()
            ctx.route('**/*', route_handler)
            page, errors = open_page(ctx, 'manager.html')
            probe = row_probe(page, 'LANGPROBE')
            check('manager (no secret): public report row is rendered', probe.get('found'), probe)
            if probe.get('found'):
                check('manager (no secret): worker language not in the row text', 'Tiếng Việt' not in probe['text'] and 'Vietnamese' not in probe['text'])
                check('manager (no secret): worker language not in row data-lang', probe['lang'] not in ('Vietnamese', 'Tiếng Việt', 'vi'), probe['lang'])
            check('manager (no secret): sign-in box is visible with a password field',
                  page.evaluate("getComputedStyle(document.getElementById('admin-signin')).display") != 'none'
                  and page.get_attribute('#admin-signin-input', 'type') == 'password')
            hostile_ran = page.evaluate('window.__pwn')
            check('manager (no secret): hostile note is not executed', hostile_ran in (None, 0) and page.query_selector('img[src="x"]') is None)
            check('manager (no secret): no console errors or uncaught exceptions', not errors, errors)
            ctx.close()

            # --- 2. Manager, secret typed into the box: sessionStorage only, actions work.
            ctx = browser.new_context()
            ctx.route('**/*', route_handler)
            page, errors = open_page(ctx, 'manager.html')
            page.fill('#admin-signin-input', SECRET)
            page.click('#admin-signin-form button[type=submit]')
            page.wait_for_timeout(1500)
            stored_session = page.evaluate(f"sessionStorage.getItem('{KEY}')")
            stored_local = page.evaluate(f"localStorage.getItem('{KEY}')")
            check('manager sign-in: secret stored in sessionStorage', stored_session == SECRET)
            check('manager sign-in: secret not written to localStorage', stored_local is None, stored_local is not None)
            check('manager sign-in: sign-in form hidden after sign-in',
                  page.evaluate("getComputedStyle(document.getElementById('admin-signin-form')).display") == 'none')
            probe = row_probe(page, 'LANGPROBE')
            check('manager (signed in): worker language shown in the row (admin view)', probe.get('found') and probe['lang'] == 'Tiếng Việt', probe)
            if probe.get('found'):
                ok = page.evaluate('''(id) => fetch(window.MOBILE_SERVER_URL + '/reports/' + id, {method: 'DELETE', headers: adminHeaders()}).then(r => r.status)''', probe['id'])
                check('manager (signed in): delete action returns 200', ok == 200, ok)
            status = page.evaluate('''() => fetch(window.MOBILE_SERVER_URL + '/ai-report/site', {method: 'POST',
                headers: adminHeaders({'Content-Type': 'application/json'}), body: JSON.stringify({html: '<p>ok</p>'})}).then(r => r.status)''')
            check('manager (signed in): AI-report save returns 200', status == 200, status)
            check('manager: no console errors or uncaught exceptions (signed in)', not errors, errors)
            ctx.close()

            # --- 3. Manager, older setup: secret in localStorage. Actions still work.
            ctx = browser.new_context()
            ctx.route('**/*', route_handler)
            page, errors = open_page(ctx, 'manager.html')
            page.evaluate(f"localStorage.setItem('{KEY}', '{SECRET}')")
            page.reload(wait_until='domcontentloaded')
            page.wait_for_timeout(2500)
            probe = row_probe(page, 'XSSPROBE')
            check('manager (localStorage secret): hostile report row rendered', probe.get('found'), probe)
            check('manager (localStorage secret): sign-in form hidden', page.evaluate("getComputedStyle(document.getElementById('admin-signin-form')).display") == 'none')
            pwn = page.evaluate('window.__pwn')
            check('manager: hostile <img onerror>/<script> in report note is not executed', pwn is None and page.query_selector('img[src="x"]') is None, pwn)
            check('manager (localStorage secret): no console errors or uncaught exceptions', not errors, errors)
            ctx.close()

            # --- 4. Government page: no errors, sign-in box flow.
            ctx = browser.new_context()
            ctx.route('**/*', route_handler)
            page, errors = open_page(ctx, 'government.html')
            check('government (no secret): sign-in box visible', page.evaluate("getComputedStyle(document.getElementById('admin-signin')).display") != 'none')
            page.fill('#admin-signin-input', SECRET)
            page.click('#admin-signin-form button[type=submit]')
            page.wait_for_timeout(1000)
            check('government sign-in: secret in sessionStorage, not localStorage',
                  page.evaluate(f"sessionStorage.getItem('{KEY}')") == SECRET and page.evaluate(f"localStorage.getItem('{KEY}')") is None)
            page.click('#admin-signout-btn')
            page.wait_for_timeout(300)
            check('government sign-out clears sessionStorage', page.evaluate(f"sessionStorage.getItem('{KEY}')") is None)
            check('government: no console errors or uncaught exceptions', not errors, errors)
            ctx.close()
            browser.close()
    finally:
        srv.kill()
        site.kill()


if __name__ == '__main__':
    run()
    passed = sum(1 for _, ok in results if ok)
    print(f'\n{passed}/{len(results)} browser checks passed. ({CDN_NOTE})')
    sys.exit(1 if failures else 0)
