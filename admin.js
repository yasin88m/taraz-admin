(function () {
  const cfg = window.TARAZ_ADMIN_CONFIG;
  const sb = (cfg && window.supabase) ? window.supabase.createClient(cfg.url, cfg.publishableKey) : null;
  let isLoadingOverview = false;
  let isSigningIn = false;

  const state = {
    users: [],
    waitlist: [],
    releases: [],
    stats: {},
  };

  const els = {
    authGate: document.getElementById('adminAuthGate'),
    dashboard: document.getElementById('adminDashboard'),
    loginForm: document.getElementById('adminLoginForm'),
    loginBtn: document.getElementById('adminLoginBtn'),
    authError: document.getElementById('adminAuthError'),
    notAllowedActions: document.getElementById('adminNotAllowedActions'),
    wrongAccountSignOut: document.getElementById('adminWrongAccountSignOut'),
    currentAdminEmail: document.getElementById('currentAdminEmail'),
    refreshBtn: document.getElementById('refreshOverviewBtn'),
    signOutBtn: document.getElementById('adminSignOutBtn'),
    notice: document.getElementById('globalNotice'),
    searchInput: document.getElementById('userSearchInput'),
    statusFilter: document.getElementById('userStatusFilter'),
    usersBody: document.getElementById('usersTableBody'),
    waitlistBody: document.getElementById('waitlistTableBody'),
    releasesGrid: document.getElementById('releasesGrid'),
    userModal: document.getElementById('userEditModal'),
    closeModalBtn: document.getElementById('closeUserModal'),
    editForm: document.getElementById('editUserForm'),
    editStatus: document.getElementById('editAccountStatus'),
    suspendHoursWrap: document.getElementById('suspendHoursWrap'),
    resetPasswordBtn: document.getElementById('resetPasswordBtn'),
    deleteUserBtn: document.getElementById('deleteUserBtn'),
    recoveryBox: document.getElementById('recoveryLinkBox'),
    recoveryInput: document.getElementById('recoveryLinkInput'),
  };

  function showNotice(msg, type = 'info') {
    if (!els.notice) return;
    els.notice.textContent = msg;
    els.notice.className = `alert ${type === 'error' ? 'error' : type === 'success' ? 'success' : ''}`;
    els.notice.hidden = false;
  }

  function formatFaDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function callAdminApi(payload) {
    const { data, error } = await sb.functions.invoke(cfg.adminFunctionName, {
      body: payload,
    });
    if (error) {
      let msg = error.message || 'خطا در ارتباط با سرور';
      try {
        const body = await error.context?.json?.();
        if (body?.error) msg = body.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }

  function renderKpis() {
    const s = state.stats || {};
    document.getElementById('kpiTotalUsers').textContent = String(s.totalUsers ?? 0);
    document.getElementById('kpiActiveUsers').textContent = String(s.activeUsers ?? 0);
    document.getElementById('kpiBlockedUsers').textContent = String((s.suspendedUsers ?? 0) + (s.bannedUsers ?? 0));
    document.getElementById('kpiTotalTx').textContent = String(s.totalTransactions ?? 0);
    document.getElementById('kpiTotalCards').textContent = String(s.totalCards ?? 0);
    document.getElementById('kpiPendingWaitlist').textContent = String(s.pendingWaitlist ?? 0);
  }

  function statusBadge(status) {
    if (status === 'BANNED') return '<span class="badge badge-banned">مسدود</span>';
    if (status === 'SUSPENDED') return '<span class="badge badge-suspended">تعلیق</span>';
    return '<span class="badge badge-active">فعال</span>';
  }

  function renderUsers() {
    const query = (els.searchInput?.value || '').trim().toLowerCase();
    const filter = els.statusFilter?.value || 'ALL';

    const filtered = state.users.filter((u) => {
      if (filter !== 'ALL' && u.account_status !== filter) return false;
      if (!query) return true;
      return (
        (u.display_name || '').toLowerCase().includes(query) ||
        (u.email || '').toLowerCase().includes(query) ||
        (u.phone || '').toLowerCase().includes(query) ||
        (u.id || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      els.usersBody.innerHTML = '<tr><td colspan="6" class="empty-cell">کاربری با این مشخصات یافت نشد.</td></tr>';
      return;
    }

    els.usersBody.innerHTML = filtered
      .map(
        (u) => `
      <tr>
        <td class="user-cell">
          <strong>${escapeHtml(u.display_name || 'بدون نام')}</strong>
          <small dir="ltr">${escapeHtml(u.email || u.phone || u.id)}</small>
        </td>
        <td>${statusBadge(u.account_status)}</td>
        <td>
          ${u.role === 'admin' ? '<span class="badge badge-admin">مدیر</span>' : '<span class="badge badge-muted">کاربر</span>'}
          ${u.family_role ? `<span class="badge badge-muted">${escapeHtml(u.family_role)}</span>` : ''}
        </td>
        <td>${u.cards_count} کارت • ${u.transactions_count} تراکنش • ${u.obligations_count} تعهد</td>
        <td>${formatFaDate(u.last_sign_in_at)}</td>
        <td>
          <button type="button" class="btn btn-outline btn-sm edit-user-btn" data-user-id="${escapeHtml(u.id)}">مدیریت</button>
        </td>
      </tr>`
      )
      .join('');

    els.usersBody.querySelectorAll('.edit-user-btn').forEach((btn) => {
      btn.addEventListener('click', () => openUserModal(btn.dataset.userId));
    });
  }

  function renderWaitlist() {
    if (!state.waitlist.length) {
      els.waitlistBody.innerHTML = '<tr><td colspan="7" class="empty-cell">هنوز درخواستی ثبت نشده است.</td></tr>';
      return;
    }

    els.waitlistBody.innerHTML = state.waitlist
      .map(
        (w) => `
      <tr>
        <td>${escapeHtml(w.full_name || '—')}</td>
        <td dir="ltr">${escapeHtml(w.contact)}</td>
        <td>${w.source === 'contact' ? 'پیام / پشتیبانی' : 'اطلاع‌رسانی نسخه'}</td>
        <td>${escapeHtml(w.message || '—')}</td>
        <td>
          <select class="select-input waitlist-status-select" data-id="${escapeHtml(w.id)}">
            <option value="NEW" ${w.status === 'NEW' ? 'selected' : ''}>جدید</option>
            <option value="CONTACTED" ${w.status === 'CONTACTED' ? 'selected' : ''}>بررسی شده</option>
            <option value="ARCHIVED" ${w.status === 'ARCHIVED' ? 'selected' : ''}>بایگانی</option>
          </select>
        </td>
        <td>${formatFaDate(w.created_at)}</td>
        <td>
          <button type="button" class="btn btn-danger-soft btn-sm delete-waitlist-btn" data-id="${escapeHtml(w.id)}">حذف</button>
        </td>
      </tr>`
      )
      .join('');

    els.waitlistBody.querySelectorAll('.waitlist-status-select').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          await callAdminApi({ action: 'update_waitlist', id: sel.dataset.id, status: sel.value });
          showNotice('وضعیت درخواست به‌روزرسانی شد.', 'success');
          await loadOverview();
        } catch (err) {
          showNotice(err.message, 'error');
        }
      });
    });

    els.waitlistBody.querySelectorAll('.delete-waitlist-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('این پیام حذف شود؟')) return;
        try {
          await callAdminApi({ action: 'update_waitlist', id: btn.dataset.id, delete: true });
          showNotice('پیام حذف شد.', 'success');
          await loadOverview();
        } catch (err) {
          showNotice(err.message, 'error');
        }
      });
    });
  }

  function renderReleases() {
    const arches = ['arm64-v8a', 'armeabi-v7a'];
    const byArch = new Map(state.releases.map((r) => [r.arch, r]));

    els.releasesGrid.innerHTML = arches
      .map((arch) => {
        const rel = byArch.get(arch) || { version: '10.2.5', arch, download_url: '', is_ready: false, release_notes: '' };
        return `
        <form class="release-card release-form" data-arch="${escapeHtml(arch)}">
          <h3>نسخه ${arch === 'arm64-v8a' ? '۶۴ بیتی (arm64-v8a)' : '۳۲ بیتی (armeabi-v7a)'}</h3>
          <div class="stack-form">
            <label class="field">
              <span>شماره نسخه</span>
              <input type="text" name="version" value="${escapeHtml(rel.version)}" required />
            </label>
            <label class="field">
              <span>لینک مستقیم دانلود APK</span>
              <input type="url" name="download_url" dir="ltr" value="${escapeHtml(rel.download_url)}" placeholder="https://..." />
            </label>
            <label class="field">
              <span>توضیحات نسخه</span>
              <input type="text" name="release_notes" value="${escapeHtml(rel.release_notes)}" />
            </label>
            <label class="checkbox-row">
              <input type="checkbox" name="is_ready" ${rel.is_ready ? 'checked' : ''} />
              <span>آماده دانلود عمومی در سایت اصلی</span>
            </label>
            <button type="submit" class="btn btn-primary">ذخیره نسخه ${escapeHtml(arch)}</button>
          </div>
        </form>`;
      })
      .join('');

    els.releasesGrid.querySelectorAll('.release-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await callAdminApi({
            action: 'upsert_release',
            arch: form.dataset.arch,
            version: fd.get('version'),
            download_url: fd.get('download_url'),
            release_notes: fd.get('release_notes'),
            is_ready: form.querySelector('input[name="is_ready"]').checked,
            is_current: true,
          });
          showNotice('اطلاعات نسخه در سایت اصلی به‌روزرسانی شد.', 'success');
          await loadOverview();
        } catch (err) {
          showNotice(err.message, 'error');
        }
      });
    });
  }

  function openUserModal(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    document.getElementById('editUserId').value = user.id;
    document.getElementById('editUserIdentity').textContent = `${user.email || user.phone || ''} • ${user.id}`;
    document.getElementById('editDisplayName').value = user.display_name || '';
    document.getElementById('editAccountStatus').value = user.account_status || 'ACTIVE';
    document.getElementById('editCurrencyView').value = user.currency_view || 'TOMAN';
    document.getElementById('editAdminNote').value = user.admin_note || '';
    els.suspendHoursWrap.hidden = user.account_status !== 'SUSPENDED';
    els.recoveryBox.hidden = true;
    els.recoveryInput.value = '';
    els.resetPasswordBtn.dataset.email = user.email || '';
    els.userModal.hidden = false;
  }

  async function loadOverview() {
    if (!sb || isLoadingOverview) return;
    isLoadingOverview = true;
    if (els.refreshBtn) {
      els.refreshBtn.disabled = true;
      els.refreshBtn.textContent = 'در حال بارگذاری...';
    }
    try {
      const data = await callAdminApi({ action: 'overview' });
      state.stats = data.stats || {};
      state.users = data.users || [];
      state.waitlist = data.waitlist || [];
      state.releases = data.releases || [];
      renderKpis();
      renderUsers();
      renderWaitlist();
      renderReleases();
    } catch (err) {
      showNotice(err.message, 'error');
    } finally {
      isLoadingOverview = false;
      if (els.refreshBtn) {
        els.refreshBtn.disabled = false;
        els.refreshBtn.textContent = 'به‌روزرسانی داده‌ها';
      }
    }
  }

  async function syncSession() {
    if (!sb) {
      els.authGate.hidden = false;
      els.dashboard.hidden = true;
      els.authError.textContent = 'اسکریپت سوپابیس بارگذاری نشد. لطفاً صفحه را رفرش کنید.';
      els.authError.hidden = false;
      return;
    }
    try {
      const { data: { session }, error: sessErr } = await sb.auth.getSession();
      if (sessErr) throw sessErr;
      const user = session?.user;
      if (!user) {
        els.authGate.hidden = false;
        els.dashboard.hidden = true;
        els.notAllowedActions.hidden = true;
        return;
      }

      if (user.app_metadata?.role !== 'admin') {
        els.authGate.hidden = false;
        els.dashboard.hidden = true;
        els.authError.textContent = 'این حساب دسترسی مدیریت (admin) ندارد. لطفاً با حساب مدیر وارد شوید یا نقش admin را روی این کاربر تنظیم کنید.';
        els.authError.hidden = false;
        els.notAllowedActions.hidden = false;
        return;
      }

      els.authError.hidden = true;
      els.notAllowedActions.hidden = true;
      els.authGate.hidden = true;
      els.dashboard.hidden = false;
      els.currentAdminEmail.textContent = user.email || '';
      await loadOverview();
    } catch (err) {
      els.authGate.hidden = false;
      els.dashboard.hidden = true;
      els.authError.textContent = err?.message || 'خطا در بررسی نشست کاربری.';
      els.authError.hidden = false;
    }
  }

  // Event listeners
  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sb) {
      els.authError.textContent = 'اتصال به سرور برقرار نیست. لطفاً صفحه را رفرش کنید.';
      els.authError.hidden = false;
      return;
    }
    if (isSigningIn) return;
    isSigningIn = true;
    if (els.loginBtn) {
      els.loginBtn.disabled = true;
      els.loginBtn.textContent = 'در حال ورود...';
    }
    els.authError.hidden = true;
    try {
      const email = document.getElementById('adminEmail').value.trim();
      const password = document.getElementById('adminPassword').value;
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        els.authError.textContent = 'ورود ناموفق بود: ایمیل یا رمز عبور نادرست است.';
        els.authError.hidden = false;
        return;
      }
      await syncSession();
    } catch (err) {
      els.authError.textContent = err?.message || 'خطا در اتصال به سوپابیس.';
      els.authError.hidden = false;
    } finally {
      isSigningIn = false;
      if (els.loginBtn) {
        els.loginBtn.disabled = false;
        els.loginBtn.textContent = 'ورود به پنل مدیریت';
      }
    }
  });

  els.wrongAccountSignOut?.addEventListener('click', async () => {
    await sb.auth.signOut();
    await syncSession();
  });

  els.signOutBtn?.addEventListener('click', async () => {
    await sb.auth.signOut();
    await syncSession();
  });

  els.refreshBtn?.addEventListener('click', loadOverview);
  els.searchInput?.addEventListener('input', renderUsers);
  els.statusFilter?.addEventListener('change', renderUsers);

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.tab;
      ['users', 'waitlist', 'releases'].forEach((name) => {
        document.getElementById(`tab-${name}`).hidden = name !== target;
      });
    });
  });

  els.closeModalBtn?.addEventListener('click', () => { els.userModal.hidden = true; });
  els.userModal?.addEventListener('click', (e) => {
    if (e.target === els.userModal) els.userModal.hidden = true;
  });
  els.editStatus?.addEventListener('change', () => {
    els.suspendHoursWrap.hidden = els.editStatus.value !== 'SUSPENDED';
  });

  els.editForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('editUserId').value;
    try {
      await callAdminApi({
        action: 'update_user',
        userId,
        display_name: document.getElementById('editDisplayName').value,
        account_status: document.getElementById('editAccountStatus').value,
        currency_view: document.getElementById('editCurrencyView').value,
        admin_note: document.getElementById('editAdminNote').value,
        ban_hours: Number(document.getElementById('editBanHours').value || 720),
      });
      els.userModal.hidden = true;
      showNotice('وضعیت و اطلاعات کاربر با موفقیت ذخیره شد.', 'success');
      await loadOverview();
    } catch (err) {
      showNotice(err.message, 'error');
    }
  });

  els.resetPasswordBtn?.addEventListener('click', async () => {
    const email = els.resetPasswordBtn.dataset.email;
    if (!email) return showNotice('این کاربر ایمیل ندارد.', 'error');
    try {
      const res = await callAdminApi({ action: 'reset_password_link', email });
      els.recoveryInput.value = res.action_link || '';
      els.recoveryBox.hidden = false;
      showNotice('لینک بازیابی رمز عبور ساخته شد.', 'success');
    } catch (err) {
      showNotice(err.message, 'error');
    }
  });

  els.deleteUserBtn?.addEventListener('click', async () => {
    const userId = document.getElementById('editUserId').value;
    if (!confirm('آیا از حذف کامل این کاربر و تمام داده‌های ابری او مطمئن هستید؟ این عمل قابل بازگشت نیست.')) return;
    try {
      await callAdminApi({ action: 'delete_user', userId });
      els.userModal.hidden = true;
      showNotice('کاربر حذف شد.', 'success');
      await loadOverview();
    } catch (err) {
      showNotice(err.message, 'error');
    }
  });

  syncSession();
})();
