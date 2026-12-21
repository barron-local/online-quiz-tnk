export const config = {
  runtime: 'edge',
};

const XOR_KEY = 'oq_tnk_2569_sec';

function encodePayload(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const keyBytes = new TextEncoder().encode(XOR_KEY);
  const xored = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    xored[i] = bytes[i] ^ keyBytes[i % keyBytes.length];
  }
  let binary = '';
  for (let i = 0; i < xored.length; i++) {
    binary += String.fromCharCode(xored[i]);
  }
  return btoa(binary);
}

export default async function handler() {
  try {
    const res = await fetch(
      'https://kruaoffy.base44.app/api/apps/6a0ad4824f769646582e846a/entities/Student'
    );
    if (!res.ok) {
      return new Response(JSON.stringify({ d: '' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    const raw = await res.json();
    const slim = Array.isArray(raw)
      ? raw
          .filter((s: Record<string, unknown>) => s.first_name && s.last_name)
          .map((s: Record<string, unknown>) => ({
            id: s.id,
            first_name: s.first_name,
            last_name: s.last_name,
            level: s.level,
            group: s.group,
            student_number: s.student_number,
          }))
      : [];

    const encoded = encodePayload(JSON.stringify(slim));
    return new Response(
      JSON.stringify({
        notice: 'Protected Payload: This response is encrypted and monitored. Unauthorized inspection or tampering is prohibited.',
        d: encoded,
      }),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'cache-control': 's-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch {
    return new Response(JSON.stringify({ d: '' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
}
