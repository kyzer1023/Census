import { Linking, View } from 'react-native';

import benchmark from '../../../backend/fixtures/dfdv-benchmark.json';
import { date, dateTime, groupDigits } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Card, Disclosure, T, Touchable } from './ui';

function Source({ label, url }: { label: string; url: string }) {
  const { colors } = useTheme();
  return (
    <Touchable accessibilityRole="link" onPress={() => Linking.openURL(url)}
      style={{ minHeight: 44, justifyContent: 'center' }}>
      <T color={colors.link} weight="medium">{label} ↗</T>
    </Touchable>
  );
}

function Result({ name, detail, value }: { name: string; detail: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <View style={{ flex: 1 }}>
        <T weight="medium">{name}</T>
        <T muted variant="caption">{detail}</T>
      </View>
      <T tabular variant="heading" color={value.startsWith('-') ? colors.down : colors.up}>
        {value.replace('-', '−')}
      </T>
    </View>
  );
}

export function Benchmark() {
  const [a, b] = benchmark.points;
  const gap = space.md;
  return (
    <Card style={{ gap: space.xs }}>
      <T variant="caption" muted>{date(a.date)} – {date(b.date)} · Historical comparison</T>
      <T variant="heading" accessibilityRole="header">What changed for shareholders?</T>
      <Disclosure title="Why did DFDV report a gain?" status={<T tabular>{benchmark.issuerChange}</T>}>
        <View style={{ gap }}>
          <T>Borrowing fell, so less of the treasury was owed back in SOL. Adjusted shares still grew faster than the remaining balance.</T>
          <Result name="Gross SOL per share" detail={a.gross + ' → ' + b.gross} value={benchmark.grossChange} />
          <Result name="After SOL borrowings" detail={a.after + ' → ' + b.after} value={benchmark.afterChange} />
          <Result name="DFDV’s net measure" detail="Company-reported · fixed SOL price" value={benchmark.issuerChange} />
          <T>DFDV also adds eligible liquid assets and subtracts other debt and preferred claims at $117.99 per SOL. Its disclosures leave some inputs unknown, so Census could only confirm the reported claim.</T>
          <Disclosure title="Check the borrowing calculation">
            <View style={{ gap }}>
              <T variant="caption" muted>Subtract borrowed SOL from holdings, then divide by the approximate adjusted share count.</T>
              {benchmark.points.map(p => (
                <View key={p.date} style={{ gap: 4 }}>
                  <T weight="medium">{date(p.date)}</T>
                  <T tabular>({groupDigits(p.holdings)} − {groupDigits(p.borrowed)}) ÷ {groupDigits(p.shares)} ≈ {p.after} SOL</T>
                </View>
              ))}
              <T muted variant="caption">Growth uses the unrounded ratios. DFDV’s Q3 shareholder letter, page 6, states</T>
              <T>“{benchmark.excerpt}”</T>
              <Source label="Shareholder letter · pages 6, 14–15" url={benchmark.letter} />
              <Source label="Quarterly results · SEC" url={benchmark.earnings} />
            </View>
          </Disclosure>
        </View>
      </Disclosure>
      <Disclosure title="DFDV stock vs holding SOL">
        <View style={{ gap }}>
          <T>DFDV shares gained more in price than SOL during these 49 days, even as gross SOL per adjusted share fell.</T>
          <Result name="DFDV common stock" detail={'$' + a.stock + ' → $' + b.stock} value={benchmark.stockChange} />
          <Result name="Direct SOL" detail={'$' + Number(a.sol).toFixed(2) + ' → $' + Number(b.sol).toFixed(2)} value={benchmark.solChange} />
          <T>A share is a claim on the business after senior claims. Holding SOL directly gives you the token. The price gap alone cannot tell us how much value the treasury strategy created.</T>
          <Disclosure title="Prices and sources">
            <View style={{ gap }}>
              <T>USD price return equals the closing price divided by the starting price, minus one. Excludes distributions, staking rewards, fees and taxes.</T>
              <T muted>Both dates use the Nasdaq regular close at 4 pm New York time and the CoinGecko hourly quote at the same instant.</T>
              {benchmark.points.map(p => <T key={p.at} tabular variant="caption">{dateTime(p.at)} · DFDV ${p.stock} · SOL ${p.sol}</T>)}
              <T muted variant="caption">Prices retrieved {dateTime(benchmark.retrievedAt)}</T>
              <Source label="DFDV closes · Yahoo Finance" url={benchmark.stockSource} />
              <Source label="SOL data provided by CoinGecko" url={benchmark.solSource} />
            </View>
          </Disclosure>
        </View>
      </Disclosure>
    </Card>
  );
}
