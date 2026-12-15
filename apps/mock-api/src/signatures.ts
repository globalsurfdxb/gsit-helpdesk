/** The signed-in agent's named email signatures. */
import { randomUUID } from 'node:crypto';
import { MAX_SIGNATURES, sortSignatures, type CreateSignatureInput, type ID, type UpdateSignatureInput } from '@helpdesk/api';
import type { Ctx } from './access';
import type { SignatureRec } from './db';
import { conflict, invalid, notFound } from './errors';
import { checkSignature } from './files';
import { rt } from './realtime';
import { toAgent, toSavedSignature } from './serialize';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function assertUniqueName(ctx: Ctx, name: string, exceptId?: ID) {
  if (ctx.agent.signatures.some((s) => s.id !== exceptId && sameName(s.name, name)))
    throw conflict(`You already have a signature called “${name.trim()}”`, { name: 'Choose a different name' });
}

function assertRoom(ctx: Ctx) {
  if (ctx.agent.signatures.length >= MAX_SIGNATURES) throw invalid(`You can keep up to ${MAX_SIGNATURES} signatures. Delete one first.`);
}

function find(ctx: Ctx, id: ID) {
  const s = ctx.agent.signatures.find((x) => x.id === id);
  if (!s) throw notFound('Signature');
  return s;
}

function makeDefault(ctx: Ctx, target: SignatureRec) {
  for (const s of ctx.agent.signatures) s.isDefault = s === target;
}

/** Other open tabs of the same agent refetch their profile */
const changed = (ctx: Ctx) => rt.toAgents('agent:updated', toAgent(ctx.agent));

export function listSignatures(ctx: Ctx) {
  return sortSignatures(ctx.agent.signatures).map(toSavedSignature);
}

export function createSignature(ctx: Ctx, input: CreateSignatureInput) {
  assertRoom(ctx);
  assertUniqueName(ctx, input.name);
  const rec: SignatureRec = {
    id: `sig_${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    doc: checkSignature(ctx, input.doc),
    isDefault: false,
    updatedAt: new Date().toISOString(),
  };
  ctx.agent.signatures.push(rec);
  // The first signature, or one created as default, becomes the default
  if (input.isDefault || ctx.agent.signatures.length === 1) makeDefault(ctx, rec);
  changed(ctx);
  return toSavedSignature(rec);
}

export function updateSignature(ctx: Ctx, id: ID, input: UpdateSignatureInput) {
  const rec = find(ctx, id);
  if (input.name !== undefined) {
    assertUniqueName(ctx, input.name, id);
    rec.name = input.name.trim();
  }
  if (input.doc) rec.doc = checkSignature(ctx, input.doc);
  if (input.isDefault) makeDefault(ctx, rec);
  rec.updatedAt = new Date().toISOString();
  changed(ctx);
  return toSavedSignature(rec);
}

export function duplicateSignature(ctx: Ctx, id: ID) {
  assertRoom(ctx);
  const source = find(ctx, id);
  const base = `${source.name.slice(0, 32)} (copy`;
  let name = `${base})`;
  for (let n = 2; ctx.agent.signatures.some((s) => sameName(s.name, name)); n++) name = `${base} ${n})`;
  const rec: SignatureRec = {
    id: `sig_${randomUUID().slice(0, 8)}`,
    name,
    doc: structuredClone(source.doc),
    isDefault: false,
    updatedAt: new Date().toISOString(),
  };
  ctx.agent.signatures.push(rec);
  changed(ctx);
  return toSavedSignature(rec);
}

export function deleteSignature(ctx: Ctx, id: ID) {
  const rec = find(ctx, id);
  ctx.agent.signatures = ctx.agent.signatures.filter((s) => s !== rec);
  // The oldest remaining signature takes over as default
  const next = ctx.agent.signatures[0];
  if (rec.isDefault && next) makeDefault(ctx, next);
  changed(ctx);
}
