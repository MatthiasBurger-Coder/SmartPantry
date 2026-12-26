export default {
  server: {
    port: 25173,
    proxy: { '/api': process.env.SMARTPANTRY_API_TARGET ?? 'http://127.0.0.1:28080' }
  }
};
