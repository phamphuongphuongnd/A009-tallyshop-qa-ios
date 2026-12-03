module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // Drizzle migrations (drizzle/*.sql) are bundled as strings.
      ['inline-import', { extensions: ['.sql'] }],
      // Startup: one module per lucide icon instead of the ~2,100-module package entry (babel/lucidePerIcon.js).
      './babel/lucidePerIcon',
      // Production: no console.log / info / debug from app code (babel/stripConsole.js).
      './babel/stripConsole',
    ],
  };
};
