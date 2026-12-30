import { Router } from 'express';
import type { Row, Store } from '../db/store.js';
import { assert, param } from '../lib/http.js';
import { publicSectionState, allPublicSectionStates, computeSectionState } from '../lib/schedule.js';
import { buildSectionList, guildList, sectionStats, soloEntries } from '../lib/lists.js';
import { visibleEvents } from '../lib/events.js';
import { SECTIONS, DEFAULT_SETTINGS } from '../db/schema.js';
import { sheetsEnabled, masterPasswordConfigured } from '../config.js';

export const publicRouter = Router();

function settingsMap(store: Store): Record<string, string> {
  const row = store.getById<Row>('SETTINGS', 'app');
  let stored: Record<string, string> = {};
  if (row && row.value) {
    try {
      const parsed = JSON.parse(String(row.value));
      if (parsed && typeof parsed === 'object') stored = parsed;
    } catch {
      stored = {};
    }
  }
  return { ...DEFAULT_SETTINGS, ...stored };
}

publicRouter.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'YT EVENT',
    store: sheetsEnabled ? 'google-sheets' : 'durable-local',
    masterConfigured: masterPasswordConfigured(),
    time: new Date().toISOString(),
  });
});

publicRouter.get('/overview', (req, res) => {
  const store = req.store;
  const settings = settingsMap(store);
  const sections = allPublicSectionStates(store);
  const events = visibleEvents(store);
  const upcoming = events
    .filter((event) => ['UPCOMING', 'REGISTRATION_OPEN'].includes(String(event.status)))
    .slice(0, 4);
  const posts = store
    .list<Row>('EVENT_POSTS')
    .filter((post) => post.status === 'PUBLISHED')
    .map((post) => ({
      ...post,
      commentCount: store.find<Row>('COMMENTS', (c) => c.postId === post.id && c.status === 'VISIBLE').length,
    }))
    .sort((a: Row, b: Row) => {
      const pin = Number(b.pinned === true || b.pinned === 'true') - Number(a.pinned === true || a.pinned === 'true');
      if (pin !== 0) return pin;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    })
    .slice(0, 6);
  const activePlayers = store.list<Row>('PROFILES').filter((p) => p.status === 'ACTIVE').length;
  const soloCount = soloEntries(store).length;
  const teamCount = (['DUO', 'SQUAD', 'GUILD'] as const).reduce((sum, section) => {
    const states = computeSectionState(store, section);
    if (!states.listVisible) return sum;
    const items = buildSectionList(store, section).items as unknown[];
    return sum + items.length;
  }, 0);
  res.json({
    settings: {
      supportEmail: settings.supportEmail,
      youtubeGamingHiru: settings.youtubeGamingHiru,
      youtubeYtEvent: settings.youtubeYtEvent,
      whatsappGroupUrl: settings.whatsappGroupUrl,
      logoUrl: settings.logoUrl,
      brandBannerUrl: settings.brandBannerUrl,
      aboutText: settings.aboutText,
    },
    sections,
    events,
    upcomingEvents: upcoming,
    posts,
    stats: { registeredPlayers: activePlayers, soloJoined: soloCount, teams: teamCount, totalEvents: events.length },
  });
});

publicRouter.get('/settings', (req, res) => {
  res.json({ settings: settingsMap(req.store) });
});

publicRouter.get('/sections', (req, res) => {
  res.json({ sections: allPublicSectionStates(req.store), stats: sectionStats(req.store) });
});

publicRouter.get('/events', (req, res) => {
  res.json({ events: visibleEvents(req.store) });
});

publicRouter.get('/events/:id', (req, res) => {
  const store = req.store;
  const event = visibleEvents(store).find((row) => row.id === param(req, 'id'));
  assert(event, 404, 'Event not found.', 'not_found');
  res.json({ event });
});

publicRouter.get('/posts', (req, res) => {
  const store = req.store;
  const posts = store
    .list<Row>('EVENT_POSTS')
    .filter((post) => post.status === 'PUBLISHED')
    .map((post) => ({
      ...post,
      commentCount: store.find<Row>('COMMENTS', (c) => c.postId === post.id && c.status === 'VISIBLE').length,
    }));
  res.json({ posts });
});

publicRouter.get('/posts/:id/comments', (req, res) => {
  const store = req.store;
  const post = store.getById<Row>('EVENT_POSTS', param(req, 'id'));
  assert(post && post.status === 'PUBLISHED', 404, 'Post not found.', 'not_found');
  const comments = store
    .find<Row>('COMMENTS', (c) => c.postId === post.id && c.status === 'VISIBLE')
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((c) => ({ id: c.id, parentId: c.parentId, playerNumber: c.playerNumber, gamingName: c.gamingName, body: c.body, createdAt: c.createdAt }));
  res.json({ comments });
});

/**
 * Public lists. When an administrator hides a section's player list the API
 * returns 403 with no items, so hidden contents cannot be retrieved directly.
 */
publicRouter.get('/lists/:section', (req, res) => {
  const section = String(param(req, 'section') || '').toUpperCase();
  assert((SECTIONS as readonly string[]).includes(section), 400, 'Unknown section.', 'bad_section');
  const listed = buildSectionList(req.store, section as any);
  assert(listed.visible, 403, 'This player list is currently hidden by the administrator.', 'list_hidden');
  res.json(listed);
});

publicRouter.get('/guilds', (req, res) => {
  const state = computeSectionState(req.store, 'GUILD');
  assert(state.listVisible, 403, 'The guild list is currently hidden by the administrator.', 'list_hidden');
  res.json({ guilds: guildList(req.store) });
});

export { settingsMap };
