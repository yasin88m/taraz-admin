// Self-contained Supabase public config for subdomain deployment (e.g. admin.taraz.ir)
(function (global) {
  global.TARAZ_ADMIN_CONFIG = {
    url: 'https://qozpiccvxunxwmbtkjhu.supabase.co',
    publishableKey: 'sb_publishable_PpQBfTOzff6IfOxEouZYpw_utqD3EKC',
    adminFunctionName: 'admin-users',
  };
})(typeof window !== 'undefined' ? window : globalThis);
