export default {
  server: {
    port: 25173,
    proxy: { '/api': 'http://127.0.0.1:28080' }
  }
};
