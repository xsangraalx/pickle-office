/*!
 * VILLAGE-ACCESS-CONTROL-FINAL | AI Village 진입 게이트 (브라우저 부트)
 *
 * 이 파일 하나를 `<head>` 에 넣으면(패치 0001) AI Village 는
 *   ① 운영 호스트에서 공개 데모(데모 파라미터) 진입을 닫고
 *   ② 승인된 Google 계정으로 로그인하기 전에는 잠금 화면만 보여 주고
 *   ③ 로그아웃·만료·계정 전환 때 비공개 화면·메모리·저장소를 지웁니다.
 *
 * 로그인은 새로 만들지 않습니다. `index.html` 과 같은 Firebase 프로젝트·같은 `LOCAL` 지속성을 쓰므로
 * 같은 출처에서 이미 로그인했다면 다시 로그인하지 않습니다.
 *
 * 화면(포로리)은 `window.VillageAccess` 로 상태를 읽습니다:
 *   VillageAccess.authState() · onAuthChange(fn) · canAccess(area) · areas() · privateSnapshot(bridge)
 */
(function bootVillageAccess(global) {
  'use strict';

  var doc = global.document;
  if (!doc) return;

  /* ---------- 1) 공개 데모 진입 차단 (다른 스크립트보다 먼저) ---------- */
  var host = global.location ? String(global.location.hostname || '') : '';
  var isDevHost = host === '' || /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)$/i.test(host) || /\.(local|localhost|test)$/i.test(host);
  try {
    var params = new URLSearchParams(global.location.search || '');
    if (params.has('demo') && !isDevHost) {
      params.delete('demo');
      var rest = params.toString();
      var url = (global.location.pathname || '/') + (rest ? '?' + rest : '') + (global.location.hash || '');
      if (global.history && typeof global.history.replaceState === 'function') global.history.replaceState(null, '', url);
      global.__villageDemoBlocked = true;
    }
  } catch (error) {
    /* 주소를 못 바꿔도 아래 잠금은 그대로 적용된다 */
  }

  /* ---------- 2) import 전 임시 잠금 (모듈 로드가 실패해도 화면은 열리지 않는다) ---------- */
  var fallback = null;
  function mountFallback(message) {
    if (!doc.body || doc.getElementById('village-access-gate')) return;
    var panel = doc.createElement('div');
    panel.id = 'village-access-gate';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:#FBF7EF;color:#2B2A26;padding:24px;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;text-align:center;line-height:1.6;font-size:13px';
    panel.textContent = message || 'AI Village 는 승인된 Google 계정만 열 수 있습니다. 잠금 상태를 확인하는 중입니다…';
    doc.body.appendChild(panel);
    fallback = panel;
  }
  function clearFallback() {
    if (fallback && fallback.parentNode) fallback.parentNode.removeChild(fallback);
    fallback = null;
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { mountFallback(); }, { once: true });
  else mountFallback();

  /* ---------- 3) 실제 게이트 ---------- */
  (async function () {
    try {
      var mods = await Promise.all([
        import('../integration/access-control/config.mjs'),
        import('../integration/access-control/dom-gate.mjs'),
        import('../integration/access-control/session.mjs'),
        import('../integration/access-control/access-control.mjs'),
        import('../integration/access-control/village-adapter.mjs'),
        import('../integration/access-control/owner-verify.mjs')
      ]);
      var config = mods[0];
      var domGate = mods[1];
      var session = mods[2];
      var accessMod = mods[3];
      var adapterMod = mods[4];
      var verifyMod = mods[5];

      var firebase = global.firebase;
      var resolved = null;
      if (firebase) {
        try {
          resolved = session.resolveFirebaseSession({ firebase: firebase, config: config.FIREBASE_PUBLIC_CONFIG });
        } catch (error) {
          global.__villageAccessError = String((error && error.message) || error);
        }
      }

      async function signIn(activeAuth) {
        if (!firebase || !firebase.auth || !firebase.auth.GoogleAuthProvider) throw new Error('FIREBASE_SDK_REQUIRED');
        var provider = new firebase.auth.GoogleAuthProvider();
        if (provider.setCustomParameters) provider.setCustomParameters({ prompt: 'select_account' });
        try {
          await activeAuth.signInWithPopup(provider);
        } catch (error) {
          var code = (error && error.code) || '';
          if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/unauthorized-domain') {
            await activeAuth.signInWithRedirect(provider);
            return;
          }
          throw error;
        }
      }

      var gate = domGate.createDomGate({ document: doc, onSignIn: function () { return access.signIn(); } });

      var access = accessMod.createVillageAccessControl({
        auth: resolved ? resolved.auth : null,
        config: config.FIREBASE_PUBLIC_CONFIG,
        /* 소유자 스코프(2026-12-03 확정) — UID 일치로만 개인 영역을 엽니다.
           값이 없으면 fail-closed(아무에게도 안 열림) 그대로입니다. */
        owner: config.OWNER_SCOPE || config.OWNER_SCOPE_PLACEHOLDER,
        document: doc,
        storage: safeStorage('sessionStorage'),
        localStorage: safeStorage('localStorage'),
        signIn: signIn,
        onStateChange: function (snapshot) { paint(snapshot); }
      });

      /* 소유자 판정 — `OWNER_SCOPE.uid`(배포 주입값)가 없으면 RTDB 규칙이 소유자에게만 열어 주는
         `/ownerVerify` 를 ID 토큰으로 한 번 읽어 판정한다(2026-12-03 P0 B안). 저장소에 UID 를 두지 않는다.
         200 → 소유자, 401/403 → 다른 계정, 그 밖은 '미확인' — 미확인으로는 절대 소유자로 승격하지 않는다. */
      var ownerVerifyUid = null;
      function clearOwnerVerified() {
        try { global.PAV_OWNER_VERIFIED = false; } catch (error) { /* 무시 */ }
      }
      async function runOwnerVerify(snapshot) {
        try {
          var scope = config.OWNER_SCOPE || {};
          if (scope.uid) { clearOwnerVerified(); return; }          /* 주입값이 있으면 기존 경로 그대로 */
          if (!snapshot || snapshot.state !== 'signed_in' || !snapshot.uid) { clearOwnerVerified(); return; }
          if (ownerVerifyUid === snapshot.uid && global.PAV_OWNER_VERIFIED === true) return;
          ownerVerifyUid = snapshot.uid;
          var verifier = verifyMod.createOwnerVerifier({
            fetchImpl: typeof global.fetch === 'function' ? global.fetch.bind(global) : null,
            getIdToken: function () {
              var auth = resolved && resolved.auth;
              var user = auth && auth.currentUser;
              return user && typeof user.getIdToken === 'function' ? user.getIdToken() : null;
            },
            databaseUrl: config.FIREBASE_PUBLIC_CONFIG.databaseURL
          });
          var verdict = await verifier.verify({ uid: snapshot.uid });
          global.PAV_OWNER_VERIFIED = verdict.result === verifyMod.OWNER_VERIFY_RESULT.VERIFIED;
          global.PAV_OWNER_VERIFY = verdict;
        } catch (error) {
          clearOwnerVerified();
        }
      }

      function paint(snapshot) {
        if (!snapshot) return;
        if (snapshot.state === 'signed_in') {
          clearFallback();
          gate.hide();
          runOwnerVerify(snapshot);
          return;
        }
        clearOwnerVerified();
        ownerVerifyUid = null;
        clearFallback();
        gate.show(snapshot.state, snapshot.code || null);
      }

      access.start();
      paint(access.status());

      var adapter = adapterMod.createVillageAuthAdapter({ access: access });
      adapterMod.publishWindow(adapter, global);
      global.VillageAccess = adapter;
      global.VillageAccessDiagnostics = function () { return access.diagnostics(); };

      /* 만료 확인 — 탭이 보일 때만, 60초에 한 번 */
      var interval = global.setInterval(function () {
        if (doc.visibilityState === 'hidden') return;
        access.checkExpiry();
      }, config.SESSION.expiryCheckMs);
      if (interval && typeof interval.unref === 'function') interval.unref();

      doc.addEventListener('visibilitychange', function () {
        if (doc.visibilityState !== 'visible') return;
        var snapshot = access.status();
        if (snapshot.state === 'signed_in') access.refresh();
        else access.checkExpiry();
      });

      /* 다른 탭에서 로그아웃/계정 전환 — Firebase 가 상태를 다시 보내지만, 우리 저장소도 함께 지운다 */
      global.addEventListener('storage', function (event) {
        if (!event || typeof event.key !== 'string') return;
        if (event.key.indexOf(config.STORAGE_NAMESPACE) === 0) access.checkExpiry();
      });
    } catch (error) {
      global.__villageAccessError = String((error && error.stack) || error);
      mountFallback('AI Village 잠금 장치를 불러오지 못했습니다. 새로 고침해 주세요. (게이트는 잠금 상태로 유지됩니다)');
      if (doc.documentElement) doc.documentElement.setAttribute('data-village-access', 'error');
    }
  })();

  function safeStorage(name) {
    try {
      var store = global[name];
      return store && typeof store.getItem === 'function' ? store : null;
    } catch (error) {
      return null;
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
