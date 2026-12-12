import Svg, { Circle, Path } from 'react-native-svg';

export type IconName =
  | 'brand' | 'activity' | 'back' | 'forward' | 'star' | 'settings' | 'search' | 'info'
  | 'check' | 'home' | 'list' | 'insights' | 'sort';

type Props = { name: IconName; size?: number; color: string; strokeWidth?: number; filled?: boolean };

export function Icon({ name, size = 24, color, strokeWidth = 2, filled = false }: Props) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === 'brand' && (
        <>
          <Path d="M19.7 5.6a10 10 0 1 0 0 12.8M16.4 8.3a5.75 5.75 0 1 0 0 7.4" />
          <Circle cx="12" cy="12" r="1.5" fill={color} stroke="none" />
        </>
      )}
      {name === 'activity' && <Path d="M2 12h5l3-8 4 16 3-8h5" />}
      {name === 'back' && <Path d="M15 18l-6-6 6-6" />}
      {name === 'forward' && <Path d="M9 18l6-6-6-6" />}
      {name === 'star' && (
        <Path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z" fill={filled ? color : 'none'} />
      )}
      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" />
          <Path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
        </>
      )}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" />
          <Path d="m20 20-3.5-3.5" />
        </>
      )}
      {name === 'info' && (
        <>
          <Circle cx="12" cy="12" r="9" />
          <Path d="M12 8v5M12 16h.01" />
        </>
      )}
      {name === 'check' && <Path d="M20 6 9 17l-5-5" />}
      {name === 'home' && <Path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" />}
      {name === 'list' && <Path d="M4 6h16M4 12h16M4 18h16" />}
      {name === 'insights' && <Path d="M5 20V10M12 20V4M19 20v-7" />}
      {name === 'sort' && <Path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />}
    </Svg>
  );
}
