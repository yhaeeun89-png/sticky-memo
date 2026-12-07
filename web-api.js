// 아이폰(웹) 버전: PC 앱과 같은 window.api 를 Firebase 로 구현
(function () {
  const params = new URLSearchParams(location.search);
  let user = null, ready, cache = new Map(), changedCbs = [], remoteCbs = [], statusCbs = [];
  let lastWrite = Promise.resolve();
  const status = () => user ? { state: 'synced', email: user.email, msg: '' } : { state: 'signed-out', email: null, msg: '' };

  ready = new Promise(res => {
    let first = true;
    FB.onUser(u => {
      user = u;
      statusCbs.forEach(cb => cb(status()));
      if (u) {
        FB.watchNotes(u.uid, (changes, snap) => {
          changes.forEach(c => { if (c.type === 'removed' || c.deleted) cache.delete(c.id); else cache.set(c.id, c); });
          changedCbs.forEach(cb => cb());
          if (!snap.metadata.hasPendingWrites) changes.forEach(c => { if (c.type === 'modified' && !c.deleted) remoteCbs.forEach(cb => cb(c)); });
          if (first) { first = false; res(); }
        }, () => { if (first) { first = false; res(); } });
      } else {
        cache.clear(); changedCbs.forEach(cb => cb());
        if (first) { first = false; res(); }
      }
    });
  });

  const go = url => { lastWrite.finally(() => { location.href = url; }); };

  window.api = {
    platform: 'web',
    ready: () => ready,
    listNotes: async () => { await ready; return [...cache.values()].map(n => ({ ...n, open: false })); },
    getNote: async id => {
      await ready;
      if (!user) { location.replace('./'); return null; }
      const n = cache.get(id) || await FB.getNote(user.uid, id).catch(() => null);
      if (n && !n.deleted) return { id, html: n.html || '', color: n.color || '#FFE5F1', pinned: false, updated: n.updated };
      if (params.get('new')) return { id, html: '', color: localStorage.getItem('lastColor') || '#FFE5F1', pinned: false, isNew: true };
      return null;
    },
    saveNote: (id, patch) => {
      if (!user) return Promise.resolve(false);
      const data = {};
      if ('html' in patch) data.html = patch.html;
      if ('color' in patch) { data.color = patch.color; try { localStorage.setItem('lastColor', patch.color); } catch {} }
      if (!Object.keys(data).length) return Promise.resolve(true);
      const prev = cache.get(id);
      data.updated = Date.now(); data.deleted = false;
      if (!prev) { data.created = data.updated; if (!('color' in data)) data.color = localStorage.getItem('lastColor') || '#FFE5F1'; }
      cache.set(id, { ...(prev || {}), id, ...data });
      lastWrite = FB.putNote(user.uid, id, data).catch(e => alert('저장 실패: ' + FB.errMsg(e)));
      return lastWrite;
    },
    newNote: () => { go('note.html?new=1&id=' + crypto.randomUUID()); },
    openNote: id => { go('note.html?id=' + encodeURIComponent(id)); },
    openList: () => go('./'),
    closeWindow: () => {
      // 빈 메모로 닫으면 삭제
      const id = params.get('id'); const n = id && cache.get(id);
      if (n && user && !(n.html || '').replace(/<[^>]+>|&nbsp;/g, '').trim() && !/<img/i.test(n.html || '')) {
        lastWrite = FB.putNote(user.uid, id, { deleted: true, html: '', updated: Date.now() });
      }
      go('./');
    },
    deleteNote: async id => {
      if (!confirm('이 메모를 삭제할까요?\n로그인한 PC에서도 함께 삭제돼요.')) return false;
      lastWrite = FB.putNote(user.uid, id, { deleted: true, html: '', updated: Date.now() });
      go('./');
      return true;
    },
    openExternal: url => { location.href = url; },
    onNotesChanged: cb => changedCbs.push(cb),
    onRemoteUpdate: cb => {
      const id = params.get('id');
      remoteCbs.push(c => { if (c.id === id) cb({ html: c.html, color: c.color }); });
    },
    auth: async cmd => {
      try {
        if (cmd.type === 'signIn') await FB.signIn(cmd.email.trim(), cmd.pw);
        else if (cmd.type === 'signUp') await FB.signUp(cmd.email.trim(), cmd.pw);
        else if (cmd.type === 'reset') await FB.resetPw(cmd.email.trim());
        else if (cmd.type === 'signOut') await FB.signOut();
        return { ok: true };
      } catch (e) { return { ok: false, msg: FB.errMsg(e) }; }
    },
    getSyncStatus: async () => { await ready; return status(); },
    onSyncStatus: cb => statusCbs.push(cb)
  };
})();
