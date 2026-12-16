import React, {useCallback, useEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';

import heroBg from '../../../static/img/home/hero-meadow-20261013-111741-0.jpg';
import slideSow from '../../../static/img/home/slide-sow.jpg';
import slideGrow from '../../../static/img/home/slide-grow.jpg';
import slideStyle from '../../../static/img/home/slide-style.jpg';

import styles from './styles.module.css';

function Clover({className}: {className?: string}): React.ReactNode {
  const leaf =
    'M0 0 C -15 -11, -21 -24, -12 -32 C -6 -37, 0 -32, 0 -25 ' +
    'C 0 -32, 6 -37, 12 -32 C 21 -24, 15 -11, 0 0 Z';
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g transform="translate(50 44)" fill="currentColor">
        {[45, 135, 225, 315].map((angle) => (
          <path key={angle} transform={`rotate(${angle})`} d={leaf} />
        ))}
      </g>
      <path
        d="M50 48 Q 57 70 45 92"
        stroke="currentColor"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Sparkle({className}: {className?: string}): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 1.5 L14.2 9.8 L22.5 12 L14.2 14.2 L12 22.5 L9.8 14.2 L1.5 12 L9.8 9.8 Z"
        fill="currentColor"
      />
    </svg>
  );
}

function Chevron({className}: {className?: string}): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M15 5 L8 12 L15 19"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const FLOATING_CLOVERS = [
  {left: '2%', top: '10%', size: 34, delay: '0s', duration: '11s', opacity: 0.34},
  {left: '8%', top: '30%', size: 18, delay: '5.2s', duration: '9.5s', opacity: 0.24},
  {left: '5%', top: '55%', size: 26, delay: '2.4s', duration: '12s', opacity: 0.28},
  {left: '3%', top: '80%', size: 20, delay: '4.1s', duration: '10s', opacity: 0.26},
  {left: '13%', top: '8%', size: 22, delay: '1.2s', duration: '13s', opacity: 0.26},
  {left: '15%', top: '45%', size: 16, delay: '3.3s', duration: '8.5s', opacity: 0.2},
  {left: '12%', top: '70%', size: 28, delay: '0.7s', duration: '11.5s', opacity: 0.3},
  {left: '19%', top: '20%', size: 15, delay: '4.8s', duration: '9s', opacity: 0.22},
  {left: '22%', top: '62%', size: 24, delay: '2.9s', duration: '12.5s', opacity: 0.27},
  {left: '27%', top: '5%', size: 20, delay: '1.7s', duration: '10.5s', opacity: 0.24},
  {left: '30%', top: '33%', size: 14, delay: '5.6s', duration: '8s', opacity: 0.2},
  {left: '33%', top: '88%', size: 22, delay: '0.4s', duration: '11s', opacity: 0.26},
  {left: '38%', top: '55%', size: 17, delay: '3.8s', duration: '13.5s', opacity: 0.22},
  {left: '44%', top: '12%', size: 26, delay: '2.1s', duration: '9.5s', opacity: 0.28},
  {left: '46%', top: '74%', size: 19, delay: '5s', duration: '12s', opacity: 0.24},
  {left: '52%', top: '40%', size: 15, delay: '1.4s', duration: '10s', opacity: 0.2},
  {left: '56%', top: '8%', size: 24, delay: '4.4s', duration: '11.5s', opacity: 0.27},
  {left: '60%', top: '84%', size: 30, delay: '0.9s', duration: '9s', opacity: 0.3},
  {left: '64%', top: '28%', size: 16, delay: '2.7s', duration: '12.5s', opacity: 0.21},
  {left: '68%', top: '58%', size: 22, delay: '5.3s', duration: '8.5s', opacity: 0.26},
  {left: '73%', top: '14%', size: 18, delay: '3.1s', duration: '13s', opacity: 0.23},
  {left: '76%', top: '44%', size: 25, delay: '1.9s', duration: '10.5s', opacity: 0.28},
  {left: '80%', top: '76%', size: 20, delay: '4.6s', duration: '11s', opacity: 0.25},
  {left: '85%', top: '22%', size: 32, delay: '0.6s', duration: '9.5s', opacity: 0.32},
  {left: '88%', top: '52%', size: 17, delay: '5.5s', duration: '12s', opacity: 0.22},
  {left: '92%', top: '34%', size: 21, delay: '2.3s', duration: '8s', opacity: 0.24},
  {left: '91%', top: '66%', size: 27, delay: '3.6s', duration: '13.5s', opacity: 0.3},
  {left: '93%', top: '12%', size: 15, delay: '4.9s', duration: '10s', opacity: 0.2},
];

const SPARKLES: {left: string; top: string; size: number; delay: string; tone?: 'pale'}[] = [
  {left: '6%', top: '18%', size: 14, delay: '0s'},
  {left: '11%', top: '40%', size: 10, delay: '1.1s', tone: 'pale'},
  {left: '9%', top: '88%', size: 16, delay: '2.2s'},
  {left: '18%', top: '12%', size: 11, delay: '0.5s'},
  {left: '20%', top: '52%', size: 13, delay: '1.6s', tone: 'pale'},
  {left: '25%', top: '78%', size: 10, delay: '2.6s'},
  {left: '31%', top: '22%', size: 15, delay: '0.8s'},
  {left: '36%', top: '44%', size: 9, delay: '1.9s', tone: 'pale'},
  {left: '35%', top: '94%', size: 12, delay: '2.9s'},
  {left: '43%', top: '28%', size: 13, delay: '0.3s'},
  {left: '49%', top: '62%', size: 11, delay: '1.4s', tone: 'pale'},
  {left: '54%', top: '18%', size: 16, delay: '2.4s'},
  {left: '58%', top: '92%', size: 10, delay: '0.9s'},
  {left: '62%', top: '48%', size: 14, delay: '2s', tone: 'pale'},
  {left: '66%', top: '8%', size: 12, delay: '1.2s'},
  {left: '71%', top: '70%', size: 9, delay: '2.7s'},
  {left: '78%', top: '30%', size: 15, delay: '0.4s'},
  {left: '82%', top: '90%', size: 11, delay: '1.7s', tone: 'pale'},
  {left: '86%', top: '58%', size: 13, delay: '2.8s'},
  {left: '90%', top: '8%', size: 10, delay: '1s'},
  {left: '94%', top: '44%', size: 16, delay: '2.3s', tone: 'pale'},
  {left: '95%', top: '80%', size: 12, delay: '0.6s'},
];

type Slide = {
  img: string;
  alt: string;
  title: string;
  text: string;
};

const SLIDES: Slide[] = [
  {
    img: slideSow,
    alt: '水彩画：四叶草从泥土中生长出来，旁边散落一颗种子和一支铅笔',
    title: '写作即播种',
    text: '把想到的东西写下来，种子就已经埋进土里。',
  },
  {
    img: slideGrow,
    alt: '水彩画：金币堆成的小塔顶端长出嫩芽，旁边摊开一本书和一枚放大镜',
    title: '知识在生长',
    text: '一篇篇笔记叠起来，慢慢长成能反复查阅的森林。',
  },
  {
    img: slideStyle,
    alt: '水彩画：抱着笔记本的绿色幸运小龙，周围漂浮着马蹄铁、幸运星与彩虹',
    title: '风格由你定',
    text: '字体、主题与版式，都按自己的阅读习惯来。',
  },
];

const AUTOPLAY_MS = 5200;

function Carousel(): React.ReactNode {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const go = useCallback((next: number) => {
    const total = SLIDES.length;
    setIndex(((next % total) + total) % total);
  }, []);

  useEffect(() => {
    if (paused) {
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((i) => (i + 1) % SLIDES.length);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft') {
      go(index - 1);
    } else if (e.key === 'ArrowRight') {
      go(index + 1);
    }
  };

  const onTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const onTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (touchStartX.current === null) {
      return;
    }
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 48) {
      return;
    }
    go(delta < 0 ? index + 1 : index - 1);
  };

  const active = SLIDES[index];

  return (
    <section
      className={clsx(styles.showcase, styles.fadeUp)}
      style={{animationDelay: '0.12s'}}
      aria-roledescription="carousel"
      aria-label="站点特色"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}>
      <div className={styles.frame}>
        <div className={styles.viewport}>
          <div
            className={styles.track}
            style={{transform: `translate3d(-${index * 100}%, 0, 0)`}}>
            {SLIDES.map((slide, i) => (
              <img
                key={slide.title}
                src={slide.img}
                alt={slide.alt}
                className={styles.slideImg}
                aria-hidden={i !== index}
                loading={i === 0 ? 'eager' : 'lazy'}
                draggable={false}
              />
            ))}
          </div>
          <button
            type="button"
            className={clsx(styles.arrow, styles.arrowPrev)}
            onClick={() => go(index - 1)}
            aria-label="上一张">
            <Chevron className={styles.arrowIcon} />
          </button>
          <button
            type="button"
            className={clsx(styles.arrow, styles.arrowNext)}
            onClick={() => go(index + 1)}
            aria-label="下一张">
            <Chevron className={styles.arrowIcon} />
          </button>
        </div>

        <div className={styles.captionBar}>
          <div key={active.title} className={styles.caption}>
            <span className={styles.captionIndex}>
              {String(index + 1).padStart(2, '0')} / {String(SLIDES.length).padStart(2, '0')}
            </span>
            <strong className={styles.captionTitle}>{active.title}</strong>
            <span className={styles.captionText}>{active.text}</span>
          </div>
          <div className={styles.dots} role="tablist" aria-label="切换图片">
            {SLIDES.map((slide, i) => (
              <button
                key={slide.title}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={slide.title}
                className={clsx(styles.dot, i === index && styles.dotActive)}
                onClick={() => go(i)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function CloverHome(): React.ReactNode {
  return (
    <main className={styles.page} style={{backgroundImage: `url(${heroBg})`}}>
      <div className={styles.veil} />
      {FLOATING_CLOVERS.map((c, i) => (
        <span
          key={`c${i}`}
          className={styles.cloverFloat}
          style={{
            left: c.left,
            top: c.top,
            width: c.size,
            opacity: c.opacity,
            animationDelay: c.delay,
            animationDuration: c.duration,
          }}>
          <Clover className={styles.cloverSvg} />
        </span>
      ))}
      {SPARKLES.map((s, i) => (
        <span
          key={`s${i}`}
          className={clsx(styles.sparkle, s.tone === 'pale' && styles.sparklePale)}
          style={{left: s.left, top: s.top, width: s.size, animationDelay: s.delay}}>
          <Sparkle className={styles.cloverSvg} />
        </span>
      ))}

      <div className={styles.stage}>
        <Carousel />

        <aside className={clsx(styles.copy, styles.fadeUp)} style={{animationDelay: '0.24s'}}>
          <p className={styles.eyebrow}>
            <Clover className={styles.eyebrowIcon} />
            Lopop Docs
          </p>
          <h1 className={styles.headline}>让知识像四叶草一样生长</h1>
          <p className={styles.lead}>
            这里是 Lopop 的个人知识库：读到、想到、做过的东西都写下来，沉淀成能反复查阅的笔记，也随时在线编辑、画白板。
          </p>
          <Link className={styles.cta} to="/docs/writing/create-a-document">
            开始阅读
          </Link>
          <div className={styles.links}>
            <Link to="/editor">在线编辑</Link>
            <Link to="/whiteboard">私有白板</Link>
          </div>
        </aside>
      </div>

      <svg
        className={styles.wave}
        viewBox="0 0 1440 120"
        preserveAspectRatio="none"
        aria-hidden="true">
        <path
          className={styles.waveBack}
          d="M0 64 C 180 110 360 20 560 44 C 760 68 900 116 1100 92 C 1260 74 1360 40 1440 56 L1440 120 L0 120 Z"
        />
        <path
          className={styles.waveFront}
          d="M0 88 C 200 120 420 56 660 76 C 880 94 1080 122 1280 100 C 1360 92 1410 84 1440 88 L1440 120 L0 120 Z"
        />
      </svg>
    </main>
  );
}
