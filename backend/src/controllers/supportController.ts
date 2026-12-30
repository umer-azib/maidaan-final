import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { runRpc, type RuleResult } from '../models/matchLifecycleRepo.js';
import { VenueError } from '../models/venueRepo.js';
import { refreshInbox } from '../services/inbox.js';
import { decodeImage } from '../utils/image.js';
import { sendRuleFailure } from '../utils/ruleFailure.js';

const BUCKET = 'support-screenshots';
const LINK_SECONDS = 600;
const TYPES = ['PROBLEM', 'SUGGESTION', 'QUESTION', 'BOOKING_VENUE'];
const STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED'];
const ROLES = ['PLAYER', 'TEAM_CAPTAIN', 'HUB_OWNER'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function handler(run: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      if (req.params.id !== undefined && !UUID.test(req.params.id)) throw new VenueError(404, 'Query not found.');
      res.setHeader('Cache-Control', 'no-store');
      await run(req, res);
    } catch (error) {
      if (error instanceof VenueError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error('[SupportController]', (error as Error).message);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
}
function text(value: unknown, name: string, min: number, max: number): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length < min || clean.length > max) throw new VenueError(400, `${name} needs ${min} to ${max} characters.`);
  return clean;
}
/** A filter from the address. Empty means every value. */
function choice(value: unknown, allowed: string[], name: string): string | null {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !allowed.includes(value)) throw new VenueError(400, `Choose a ${name} from the list.`);
  return value;
}

export const SupportController = {
  /** POST /api/support. The sender is always the signed-in person. */
  create: handler(async (req, res) => {
    const userId = req.auth!.userId;
    const { type, screenshot } = req.body || {};
    if (!TYPES.includes(type)) throw new VenueError(400, 'Choose what this is about.');
    const subject = text(req.body.subject, 'The subject', 3, 120);
    const message = text(req.body.message, 'The message', 10, 2000);
    const image = screenshot ? decodeImage(screenshot) : null;
    // Checked before the upload, so refused queries leave no file, and again when the query is saved.
    const refusal: RuleResult | null = await runRpc('support_refusal', { p_user: userId, p_subject: subject, p_message: message });
    if (refusal) return sendRuleFailure(res, refusal);

    const files = supabaseAdmin.storage.from(BUCKET);
    const path = image && `${userId}/${crypto.randomUUID()}.${image.extension}`;
    if (image) {
      const { error } = await files.upload(path!, image.data, { contentType: image.type, upsert: false });
      if (error) throw new VenueError(502, 'The screenshot could not be uploaded. Try again, or send without it.');
    }
    let result: RuleResult;
    try {
      result = await runRpc('create_support_query', { p_user: userId, p_type: type, p_subject: subject, p_message: message, p_screenshot: path });
    } catch (error) {
      if (path) await files.remove([path]);
      throw error;
    }
    if (!result.success) {
      if (path) await files.remove([path]);
      return sendRuleFailure(res, result);
    }
    refreshInbox(result.adminIds);
    res.status(201).json({ id: result.id });
  }),

  /** GET /api/support. The signed-in person's own queries. */
  mine: handler(async (req, res) => {
    res.json({ queries: await runRpc('list_support_queries', { p_viewer: req.auth!.userId, p_inbox: false, p_type: null, p_role: null, p_status: null }) });
  }),

  /** GET /api/support/:id. For its sender and admins. Everyone else gets the same answer as for a query that does not exist. */
  details: handler(async (req, res) => {
    const found = await runRpc('get_support_query', { p_viewer: req.auth!.userId, p_query: req.params.id });
    if (!found) throw new VenueError(404, 'Query not found.');
    const { screenshotPath, ...query } = found;
    let screenshotUrl: string | null = null;
    if (screenshotPath) {
      // The file is private. This link stops working after ten minutes.
      const { data } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(screenshotPath, LINK_SECONDS);
      screenshotUrl = data?.signedUrl ?? null;
    }
    res.json({ query: { ...query, hasScreenshot: Boolean(screenshotPath), screenshotUrl } });
  }),

  /** GET /api/admin/support?type=&role=&status= */
  inbox: handler(async (req, res) => {
    res.json({
      queries: await runRpc('list_support_queries', {
        p_viewer: req.auth!.userId, p_inbox: true,
        p_type: choice(req.query.type, TYPES, 'type'), p_role: choice(req.query.role, ROLES, 'role'), p_status: choice(req.query.status, STATUSES, 'status'),
      }),
    });
  }),

  /** PATCH /api/admin/support/:id with a status, a reply or both. */
  answer: handler(async (req, res) => {
    const status = choice(req.body?.status, STATUSES, 'status');
    const reply = req.body?.reply ? text(req.body.reply, 'The reply', 1, 2000) : null;
    if (!status && !reply) throw new VenueError(400, 'Write a reply or choose a status.');
    const result: RuleResult = await runRpc('answer_support_query', { p_admin: req.auth!.userId, p_query: req.params.id, p_status: status, p_reply: reply });
    if (!result.success) return sendRuleFailure(res, result);
    refreshInbox([result.userId]);
    res.json({ success: true });
  }),
};
