module.exports = {
  theme: {
    extend: {
      colors: {
        paper: 'var(--paper)',
        canvas: 'var(--desk)',
        ink: 'var(--ink)',
        mint: 'var(--teal-mist)',
        'mint-border': 'var(--teal-mist-line)',
        'promo-green': 'var(--promo-green)',
        'promo-red': 'var(--promo-red)',
        'promo-orange': 'var(--promo-orange)',
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        'card-foreground': 'var(--card-foreground)',
        popover: 'var(--popover)',
        'popover-foreground': 'var(--popover-foreground)',
        primary: 'var(--primary)',
        'primary-foreground': 'var(--primary-foreground)',
        secondary: 'var(--secondary)',
        'secondary-foreground': 'var(--secondary-foreground)',
        muted: 'var(--muted)',
        'muted-foreground': 'var(--muted-foreground)',
        accent: 'var(--accent)',
        'accent-foreground': 'var(--accent-foreground)',
        destructive: 'var(--destructive)',
        danger: 'var(--danger)',
        success: 'var(--success)',
        info: 'var(--info)',
        warning: 'var(--warning)',
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        brand: 'var(--primary)',
      },
      fontFamily: {
        sans: ['var(--font-family-body)'],
        display: ['var(--font-family-display)'],
      },
      maxWidth: {
        container: 'var(--container-max)',
      },
      borderRadius: {
        card: 'var(--radius-card-token)',
        control: 'var(--radius-control)',
        pill: 'var(--radius-pill)',
      },
      boxShadow: {
        card: 'var(--shadow-card-token)',
        raised: 'var(--shadow-raised-token)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
      },
      keyframes: {
        'status-ping': {
          '75%, 100%': {
            transform: 'scale(2)',
            opacity: '0',
          },
        },
      },
      animation: {
        'status-ping': 'status-ping 1s cubic-bezier(0, 0, 0.2, 1) infinite',
      },
    },
  },
}
