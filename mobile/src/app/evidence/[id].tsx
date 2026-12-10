import { useLocalSearchParams, useRouter } from 'expo-router';
import { Linking, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { deltaColor, T, Tile, Touchable } from '../../components/ui';
import { getCompany, perShare, type PerShareSnapshot } from '../../data';
import { compact, date, int, percent } from '../../lib/format';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, space } from '../../theme/tokens';

export default function EvidenceSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const company = getCompany(String(id));
  const finding = company?.finding;
  const close = () => (router.canGoBack() ? router.back() : router.replace(`/company/${id}`));

  if (!company || !finding) {
    return (
      <View style={{ flex: 1, padding: space.xl, backgroundColor: colors.surface }}>
        <T>No evidence for this company yet.</T>
      </View>
    );
  }

  const m = perShare(finding);
  const changeText = percent(m.perShareChange, 1);

  const share = async () => {
    const message =
      `${company.shortName}: SOL per adjusted share went from ${m.before.toFixed(4)} (${date(finding.from.date)}) ` +
      `to ${m.after.toFixed(4)} (${date(finding.to.date)}), ${changeText}. Holdings ${percent(m.solChange)}, shares ${percent(m.sharesChange)}. Source: Census.`;
    try {
      await Share.share({ message });
    } catch {
      // Sharing is unavailable on some web browsers; nothing else to do.
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.surface }}
      contentContainerStyle={[styles.sheet, { paddingTop: Platform.OS === 'ios' ? space.sm : insets.top + space.sm, paddingBottom: insets.bottom + 34 }]}
    >
      {Platform.OS === 'ios' ? <View style={[styles.grabber, { backgroundColor: colors.border }]} /> : null}
      <View style={styles.between}>
        <T variant="caption" muted>{company.shortName} · SOL per share</T>
        <Touchable accessibilityRole="button" onPress={close} style={{ justifyContent: 'center' }}>
          <T weight="semibold" size={16} color={colors.link}>Done</T>
        </Touchable>
      </View>
      <T variant="title" accessibilityRole="header">Evidence and math</T>

      <View>
        <MathRow snapshot={finding.from} result={m.before} />
        <MathRow snapshot={finding.to} result={m.after} />
        <View style={[styles.between, { paddingVertical: space.md, alignItems: 'baseline' }]}>
          <T>Change per share</T>
          <T variant="heading" size={24} lineHeight={28} tabular color={deltaColor(colors, m.perShareChange)}>{changeText}</T>
        </View>
      </View>

      <View style={{ gap: 2 }}>
        <T variant="label" weight="semibold" muted accessibilityRole="header">SOURCES</T>
        {finding.sources.map((source, i) => (
          <View key={i} style={[styles.source, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="medium" lineHeight={20}>{source.title}</T>
              <T variant="caption" muted>{source.detail}</T>
            </View>
            {source.url ? (
              <Touchable
                accessibilityRole="link"
                accessibilityLabel={`Open ${source.title}, ${source.detail}`}
                onPress={() => Linking.openURL(source.url!)}
                style={{ justifyContent: 'center' }}
              >
                <T weight="semibold" color={colors.link}>Open</T>
              </Touchable>
            ) : (
              <T variant="caption" muted>Link pending</T>
            )}
          </View>
        ))}
      </View>

      {finding.caveat ? (
        <Tile style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ paddingTop: 2 }}>
            <Icon name="info" size={18} color={colors.accentText} />
          </View>
          <T variant="caption" style={{ flex: 1 }}>{finding.caveat}</T>
        </Tile>
      ) : null}

      <Touchable
        accessibilityRole="button"
        onPress={share}
        style={[styles.shareButton, { backgroundColor: colors.accent }]}
      >
        <T weight="semibold" size={16} color={colors.onAccent}>Share this finding</T>
      </Touchable>
    </ScrollView>
  );
}

function MathRow({ snapshot, result }: { snapshot: PerShareSnapshot; result: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.mathRow, { borderBottomColor: colors.border }]}>
      <T variant="caption" muted style={{ width: 84 }}>{date(snapshot.date)}</T>
      <View style={{ flex: 1, gap: 2 }}>
        <T tabular>{int(snapshot.sol)} SOL ÷ {compact(snapshot.adjustedShares, 1)} shares</T>
        <T variant="heading" tabular>= {result.toFixed(4)} SOL / share</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flexGrow: 1, paddingHorizontal: space.xl, gap: 14 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mathRow: { flexDirection: 'row', gap: 10, paddingVertical: space.md, borderBottomWidth: 1 },
  source: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, minHeight: 56, borderBottomWidth: 1 },
  shareButton: { height: 50, borderRadius: radius.tile, alignItems: 'center', justifyContent: 'center', marginTop: 'auto' },
});
