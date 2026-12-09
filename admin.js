(function () {
  const cfg = window.TARAZ_ADMIN_CONFIG;
  const sb = (cfg && window.supabase) ? window.supabase.createClient(cfg.url, cfg.publishableKey) : null;
  let isLoadingOverview = false;
  let isSigningIn = false;
  let toastTimer = null;

  const state = {
    users: [],
    waitlist: [],
    releases: [],
    stats: {},
    statusFilter: 'ALL',
    pendingDeleteUserId: null,
    pendingResetEmail: '',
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
    toast: document.getElementById('adminToast'),
    searchInput: document.getElementById('userSearchInput'),
    filterChips: document.getElementById('userFilterChips'),
    usersBody: document.getElementById('usersTableBody'),
    waitlistBody: document.getElementById('waitlistTableBody'),
    releasesGrid: document.getElementById('releasesGrid'),
    userEditModal: document.getElementById('userEditModal'),
    resetPasswordModal: document.getElementById('resetPasswordModal'),
    deleteUserModal: document.getElementById('deleteUserModal'),
    editForm: document.getElementById('editUserForm'),
    editStatus: document.getElementById('editAccountStatus'),
    suspendHoursWrap: document.getElementById('suspendHoursWrap'),
    generateResetBtn: document.getElementById('generateResetBtn'),
    copyRecoveryBtn: document.getElementById('copyRecoveryBtn'),
    confirmDeleteUserBtn: document.getElementById('confirmDeleteUserBtn'),
    recoveryBox: document.getElementById('recoveryLinkBox'),
    recoveryInput: document.getElementById('recoveryLinkInput'),
  };

  function showToast(msg, type = 'info') {
    if (!els.toast) return;
    clearTimeout(toastTimer);
    els.toast.textContent = msg;
    els.toast.className = 'toast ' + (type === 'error' ? 'error' : type === 'success' ? 'success' : '');
    els.toast.hidden = false;
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 4000);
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
    const { data, error } = await sb.functions.invoke(cfg.adminFunctionName, { body: payload });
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
    document.getElementById('tabCountUsers').textContent = String(state.users.length);
    document.getElementById('tabCountWaitlist').textContent = String(state.waitlist.length);
  }

  function statusBadge(status) {
    if (status === 'BANNED') return '<span class="badge badge-banned">مسدود</span>';
    if (status === 'SUSPENDED') return '<span class="badge badge-suspended">تعلیق</span>';
    return '<span class="badge badge-active">فعال</span>';
  }

  function renderUsers() {
    const query = (els.searchInput?.value || '').trim().toLowerCase();
    const filter = state.statusFilter || 'ALL';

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
          <div class="row-actions">
            <button type="button" class="btn btn-outline btn-sm action-edit-btn" data-user-id="${escapeHtml(u.id)}">ویرایش</button>
            <button type="button" class="btn btn-outline btn-sm action-reset-btn" data-user-id="${escapeHtml(u.id)}">بازیابی رمز</button>
            <button type="button" class="btn btn-danger-soft btn-sm action-delete-btn" data-user-id="${escapeHtml(u.id)}">حذف</button>
          </div>
        </td>
      </tr>`
      )
      .join('');

    els.usersBody.querySelectorAll('.action-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => openEditModal(btn.dataset.userId));
    });
    els.usersBody.querySelectorAll('.action-reset-btn').forEach((btn) => {
      btn.addEventListener('click', () => openResetModal(btn.dataset.userId));
    });
    els.usersBody.querySelectorAll('.action-delete-btn').forEach((btn) => {
      btn.addEventListener('click', () => openDeleteModal(btn.dataset.userId));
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
          showToast('وضعیت درخواست به‌روزرسانی شد.', 'success');
          await loadOverview();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    els.waitlistBody.querySelectorAll('.delete-waitlist-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('این پیام حذف شود؟')) return;
        try {
          await callAdminApi({ action: 'update_waitlist', id: btn.dataset.id, delete: true });
          showToast('پیام حذف شد.', 'success');
          await loadOverview();
        } catch (err) {
          showToast(err.message, 'error');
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
        <form class="release-card release-form" data-arch="${escapeHtml(arch)}" onsubmit="return false;">
          <h3>نسخه ${arch === 'arm64-v8a' ? '۶۴ بیتی (arm64-v8a)' : '۳۲ بیتی (armeabi-v7a)'}</h3>
          <div class="stack-form">
            <label class="field">
              <span>شماره نسخه</span>
              <input type="text" name="version" value="${escapeHtml(rel.version)}" required />
            </label>
            <label class="field">
              <span>لینک مستقیم دانلود</span>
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
          showToast('اطلاعات نسخه در سایت اصلی به‌روزرسانی شد.', 'success');
          await loadOverview();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openEditModal(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    document.getElementById('editUserId').value = user.id;
    document.getElementById('editUserIdentity').textContent = `${user.email || user.phone || ''} • ${user.id}`;
    document.getElementById('editDisplayName').value = user.display_name || '';
    document.getElementById('editAccountStatus').value = user.account_status || 'ACTIVE';
    document.getElementById('editCurrencyView').value = user.currency_view || 'TOMAN';
    document.getElementById('editAdminNote').value = user.admin_note || '';
    els.suspendHoursWrap.hidden = user.account_status !== 'SUSPENDED';
    els.userEditModal.hidden = false;
  }

  function openResetModal(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    if (!user.email) {
      showToast('این کاربر ایمیل ثبت‌شده ندارد.', 'error');
      return;
    }
    state.pendingResetEmail = user.email;
    document.getElementById('resetUserEmailText').textContent = `کاربر: ${user.display_name || 'بدون نام'} (${user.email})`;
    els.recoveryBox.hidden = true;
    els.recoveryInput.value = '';
    els.resetPasswordModal.hidden = false;
  }

  function openDeleteModal(userId) {
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;
    state.pendingDeleteUserId = user.id;
    document.getElementById('deleteUserTargetBox').innerHTML =
      `<strong>${escapeHtml(user.display_name || 'بدون نام')}</strong><br><span dir="ltr">${escapeHtml(user.email || user.phone || user.id)}</span>`;
    els.deleteUserModal.hidden = false;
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
      showToast(err.message, 'error');
    } finally {
      isLoadingOverview = false;
      if (els.refreshBtn) {
        els.refreshBtn.disabled = false;
        els.refreshBtn.textContent = 'به‌روزرسانی';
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
        els.authError.textContent = 'این حساب دسترسی مدیریت (admin) ندارد. لطفاً با حساب مدیر وارد شوید.';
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

  els.filterChips?.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    els.filterChips.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    state.statusFilter = chip.dataset.status || 'ALL';
    renderUsers();
  });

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

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = document.getElementById(btn.dataset.closeModal);
      if (m) m.hidden = true;
    });
  });

  [els.userEditModal, els.resetPasswordModal, els.deleteUserModal].forEach((modal) => {
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) modal.hidden = true;
    });
  });

  els.editStatus?.addEventListener('change', () => {
    els.suspendHoursWrap.hidden = els.editStatus.value !== 'SUSPENDED';
  });

  els.editForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userId = document.getElementById('editUserId').value;
    const saveBtn = document.getElementById('saveUserBtn');
    if (saveBtn) saveBtn.disabled = true;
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
      els.userEditModal.hidden = true;
      showToast('اطلاعات و وضعیت کاربر ذخیره شد.', 'success');
      await loadOverview();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  els.generateResetBtn?.addEventListener('click', async () => {
    if (!state.pendingResetEmail) return;
    els.generateResetBtn.disabled = true;
    try {
      const res = await callAdminApi({ action: 'reset_password_link', email: state.pendingResetEmail });
      els.recoveryInput.value = res.action_link || '';
      els.recoveryBox.hidden = false;
      showToast('لینک بازیابی رمز عبور ساخته شد.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.generateResetBtn.disabled = false;
    }
  });

  els.copyRecoveryBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(els.recoveryInput.value);
      showToast('لینک کپی شد.', 'success');
    } catch {
      els.recoveryInput.select();
      showToast('لینک انتخاب شد؛ با Ctrl+C کپی کنید.', 'info');
    }
  });

  els.confirmDeleteUserBtn?.addEventListener('click', async () => {
    if (!state.pendingDeleteUserId) return;
    els.confirmDeleteUserBtn.disabled = true;
    try {
      await callAdminApi({ action: 'delete_user', userId: state.pendingDeleteUserId });
      els.deleteUserModal.hidden = true;
      state.pendingDeleteUserId = null;
      showToast('کاربر به‌طور کامل حذف شد.', 'success');
      await loadOverview();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      els.confirmDeleteUserBtn.disabled = false;
    }
  });

  syncSession();
})();
