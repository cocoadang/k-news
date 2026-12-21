const tableUrl = 'https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table1.txt';

export async function recentTreasuryCapital(collectedAt: string): Promise<{ date: string; value: number }[]> {
  const response = await fetch(tableUrl, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Treasury TIC returned HTTP ' + response.status);

  const lines = (await response.text()).split(/\r?\n/);
  const header = lines.find(line => line.startsWith('country\tcountry_code\tdate\t'));
  const net = header?.split('\t').indexOf('for_lt_total_net') ?? -1;
  if (net < 0 || !lines.some(line => line.trim() === 'Millions of dollars')) {
    throw new Error('Unexpected Treasury TIC Table 1 format or units');
  }

  // TIC code 99996 is the global total. Positive net U.S. sales mean foreign purchases.
  const months = new Map<string, number>();
  for (const line of lines) {
    if (!line.startsWith('Grand Total\t99996\t')) continue;
    const row = line.split('\t');
    const date = row[2];
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(date) || date > collectedAt.slice(0, 7)) continue;
    const raw = row[net]?.trim();
    if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) continue;
    if (months.has(date)) throw new Error('Duplicate Treasury TIC month');
    // Match Treasury's press release precision of one decimal place in billions.
    const millions = Number(raw);
    months.set(date, Math.sign(millions) * Math.round(Math.abs(millions) / 100) / 10);
  }
  if (months.size < 2) throw new Error('Insufficient monthly Treasury TIC data');
  return [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-8).map(([date, value]) => ({ date, value }));
}
