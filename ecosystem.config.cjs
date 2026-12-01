module.exports = {
  apps: [
    {
      name: 'oggames',
      script: 'server/src/server.js',
      instances: 1, // Single instance recommended for SQLite consistency
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        PORT: 7000,
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      time: true,
    },
  ],
};
