export const emptyOverview = {
  shopping: {total: 0, today: 0, shared: 0, preview: []},
  household: null, notifications: 0
};

export const withOverview = request => (url, options) => url === '/api/v1/me/overview'
  ? Promise.resolve(Response.json(emptyOverview))
  : request(url, options);
