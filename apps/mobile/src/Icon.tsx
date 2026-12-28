import Svg, { Path } from 'react-native-svg';

const paths = {
  back: 'm14 5-7 7 7 7',
  pencil: 'm4 16 11-11 4 4L8 20l-5 1z M13 7l4 4',
  trash: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  warning: 'm12 3 10 18H2z M12 9v5 M12 17v.2',
  home: 'M3 10 12 2l9 8v11H3Z M9 21V12h6v9',
  cart: 'M1 3h3l3 13h12l3-10H5 M10 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0 M20 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  list: 'M8 4H5Q3 4 3 6v14q0 2 2 2h14q2 0 2-2V6q0-2-2-2h-3 M8 2h8v4H8Z M8 13l3 3 5-6',
  receipt: 'M4 2l4 2 4-2 4 2 4-2v20l-4-2-4 2-4-2-4 2Z M8 9h8 M8 13h6',
  people: 'M15 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 21q0-7 9-7t8 7 M18 3q6 4 0 8 M20 15q3 1 3 6',
  settings: 'M10 2h4l1 3 3 1 2-1 2 4-2 2v3l2 2-2 3-3-1-2 1-1 3h-4l-1-3-3-1-2 1-2-3 2-2v-3L2 9l2-4 3 1 2-1Z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  upload: 'M12 16V2m-6 6 6-6 6 6 M2 15v4q0 2 2 2h16q2 0 2-2v-4',
  plus: 'M4 12h16 M12 4v16',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  bell: 'M4 17q2-3 2-8a6 6 0 0 1 12 0q0 5 2 8Z M10 20q2 3 4 0'
};


export function Icon({ name, color }: { name: keyof typeof paths; color: string }) {
  return <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
    <Path d={paths[name]} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

export type IconName = keyof typeof paths;
