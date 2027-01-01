/**
 * OBSOLETE — not used by any deploy. Kept only so an old checkout is recognizable.
 *
 * This CMS is a static `dist/` built by Hostinger's GitHub auto-deploy on push to `main`; there is
 * no pm2 process, no global `serve` and no `/var/www/indianexaminfo-cms` on the live host. Nothing
 * here is read by `npm run build`, CI or the host. Do not run `pm2 start` against the server — it
 * either fails or starts a second, unserved process and makes a deploy look like it did something.
 *
 * Live procedure: `docs/DEPLOYMENT_GUIDE.md` §1b (push) and the Hostinger site's build log.
 * Deleting this file is an owner decision, not a cleanup an agent should make silently.
 */
module.exports = {
  apps: [
    {
      name: "indianexaminfo-cms",
      script: "serve",          // global `serve` package: npm i -g serve
      args: "dist -p 4000 -s --no-clipboard",
      cwd: "/var/www/indianexaminfo-cms",

      // Environment
      env: {
        NODE_ENV: "production",
      },

      // Process management
      instances: 1,             // SPA static server — 1 instance is sufficient
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 5000,      // Wait 5s before restart to avoid tight loop
      min_uptime: "10s",        // Must stay up 10s to count as stable start

      // Memory / performance
      max_memory_restart: "256M",
      watch: false,             // Never watch files in production

      // Logging
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      out_file: "/var/log/pm2/cms-out.log",
      error_file: "/var/log/pm2/cms-error.log",
      merge_logs: true,

      // Graceful shutdown
      kill_timeout: 5000,
      wait_ready: false,
    },
  ],
};
