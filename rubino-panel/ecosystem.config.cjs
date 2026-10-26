// اجرای پنل با pm2:  pm2 start ecosystem.config.cjs
module.exports = {
  apps: [
    {
      name: 'rubino-panel',
      cwd: __dirname,
      script: 'server.js',
      instances: 1,
      autorestart: true,
      max_memory_restart: '400M',
      env: {
        NODE_ENV: 'production',
        PORT: 8787,
        HOST: '127.0.0.1',
        BASE_PATH: '/rubino',
        DATA_DIR: './data',
      },
    },
  ],
};
