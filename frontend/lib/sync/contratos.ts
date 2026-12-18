import { getServerSupabase, type ContratoRow } from '../supabase';
import type { Contract } from '../types';

function toRow(c: Contract): ContratoRow {
  return {
    id: c.id,
    titulo: c.titulo,
    organo_contratante: c.organoContratante,
    tipo: c.tipo,
    importe: c.importe,
    estado: c.estado,
    fecha_publicacion: c.fechaPublicacion,
    fecha_adjudicacion: c.fechaAdjudicacion ?? null,
    adjudicatario: c.adjudicatario ?? null,
    enlace: c.enlace,
    synced_at: new Date().toISOString(),
  };
}

export async function syncContratosToSupabase(contratos: Contract[]): Promise<{
  rows: number;
  error: string | null;
}> {
  const db = getServerSupabase();
  const started = new Date().toISOString();

  try {
    if (contratos.length === 0) return { rows: 0, error: null };

    const rows = contratos.map(toRow);
    const { error } = await db
      .from('contratos')
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: false });

    if (error) throw new Error(error.message);

    await db.from('sync_log').insert({
      source: 'PLACE',
      rows_synced: rows.length,
      success: true,
      started_at: started,
      finished_at: new Date().toISOString(),
    });

    return { rows: rows.length, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.from('sync_log').insert({
      source: 'PLACE',
      rows_synced: 0,
      success: false,
      error_msg: msg,
      started_at: started,
      finished_at: new Date().toISOString(),
    });
    return { rows: 0, error: msg };
  }
}

/**
 * Registra en sync_log un fallo al descargar el feed de PLACE.
 * Sin esto, un error de red o un HTTP != 200 no dejaba rastro: el cron
 * devolvía el error en la respuesta y nadie lo veía.
 */
export async function logPlaceFetchError(err: unknown, started: string): Promise<{ rows: number; error: string }> {
  const msg = `Descarga del feed: ${err instanceof Error ? err.message : String(err)}`;
  try {
    await getServerSupabase().from('sync_log').insert({
      source: 'PLACE',
      rows_synced: 0,
      success: false,
      error_msg: msg.slice(0, 500),
      started_at: started,
      finished_at: new Date().toISOString(),
    });
  } catch {
    // Si tampoco se puede escribir en sync_log, el error vuelve en la respuesta del cron.
  }
  return { rows: 0, error: msg };
}
