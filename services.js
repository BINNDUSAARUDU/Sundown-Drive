'use strict';
// Optional deployment contract:
// window.SundownDriveConfig = { services: {
//   roomsBaseUrl: 'https://your-host.example/api/rooms',
//   leaderboardBaseUrl: 'https://your-host.example/api/leaderboard'
// }};
// Leaderboards use GET ?scope=global|friends&map=... and POST JSON results.
// The host supplies authentication, storage, privacy policy and rate limits.
// Room routes retain the existing same-origin /api/rooms contract on web
// deployments. File previews and leaderboards remain explicitly offline.
window.SundownDriveConfig = window.SundownDriveConfig || {};
const DriveServices = (() => {
  const configured = window.SundownDriveConfig.services || {};
  const web = location.protocol === 'http:' || location.protocol === 'https:';
  const roomsBase = configured.roomsBaseUrl || (web ? '/api/rooms' : '');
  const leaderboardBase = configured.leaderboardBaseUrl || '';

  function endpoint(base, suffix) {
    if (!base) return '';
    return base.replace(/\/+$/, '') + (suffix ? '/' + suffix : '');
  }
  async function request(url, method, body) {
    if (!url) throw new Error('Online services are not configured. Local play and records still work.');
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {'Content-Type': 'application/json'},
        ...(body === undefined ? {} : {body: JSON.stringify(body)}),
        signal: AbortSignal.timeout(9500)
      });
    } catch (error) {
      if (error.status) throw error;
      throw new Error('Online service unavailable. Local play and records still work.');
    }
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || 'Online service request failed.'), {status: response.status});
    return data;
  }
  return Object.freeze({
    roomsConfigured: !!configured.roomsBaseUrl,
    roomsEnabled: !!roomsBase,
    leaderboardConfigured: !!leaderboardBase,
    offlineMessage: 'No custom services configured. The existing same-origin room route may be available; leaderboards remain offline. Local play and personal records always work.',
    room(action, body) { return request(endpoint(roomsBase, action), 'POST', body); },
    leaveRoom(body) {
      const url = endpoint(roomsBase, 'leave');
      if (!url) return Promise.resolve();
      return fetch(url, {method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).catch(()=>{});
    },
    leaderboard(query = {}) {
      const url = endpoint(leaderboardBase, '') + (leaderboardBase ? '?' + new URLSearchParams(query) : '');
      return request(url, 'GET');
    },
    submitResult(result) {
      return request(endpoint(leaderboardBase, ''), 'POST', result);
    }
  });
})();
