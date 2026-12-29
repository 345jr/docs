import {calendarOccasionColor} from './calendarOccasions';

const magnets: Record<string, string> = {
  元旦: 'fireworks',
  春节: 'lantern',
  清明: 'swallow',
  清明节: 'qingtuan',
  劳动节: 'helmet',
  端午: 'zongzi',
  中秋: 'mooncake',
  国庆节: 'gate',
  情人节: 'heart',
  妇女节: 'tulips',
  愚人节: 'jester',
  儿童节: 'pinwheel',
  教师节: 'books',
  万圣夜: 'pumpkin',
  万圣节: 'ghost',
  平安夜: 'bells',
  圣诞节: 'tree',
  母亲节: 'carnations',
  父亲节: 'tie',
  感恩节: 'turkey',
  除夕: 'firecrackers',
  元宵节: 'tangyuan',
  七夕: 'magpies',
  重阳节: 'mountain',
  腊八节: 'porridge',
  立春: 'sprout',
  雨水: 'rain',
  惊蛰: 'ladybug',
  春分: 'blossom',
  谷雨: 'seedlings',
  立夏: 'lotus',
  小满: 'wheat',
  芒种: 'harvest',
  夏至: 'sun',
  小暑: 'melon',
  大暑: 'wave',
  立秋: 'ginkgo',
  处暑: 'fan',
  白露: 'dew',
  秋分: 'maple',
  寒露: 'chrysanthemum',
  霜降: 'persimmon',
  立冬: 'scarf',
  小雪: 'snowflake',
  大雪: 'pine',
  冬至: 'dumplings',
  小寒: 'mitten',
  大寒: 'snowman',
};

export function calendarMagnet(occasion: string | null) {
  if (!occasion) return null;
  const image = magnets[occasion];
  if (!image) return null;
  const color = calendarOccasionColor(occasion) ?? '#8b5cf6';
  return {src: `/img/calendar/${image}.webp`, color};
}