import React, { Component } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

class StartupErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Nabdjo interface failed to render:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main
          lang="ar"
          dir="rtl"
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            background: '#f4f6f9',
            color: '#182538',
            fontFamily: 'Tahoma, Arial, sans-serif',
          }}
        >
          <section
            style={{
              width: 'min(100%, 440px)',
              padding: 28,
              textAlign: 'center',
              background: '#fff',
              border: '1px solid #e9edf2',
              borderRadius: 18,
              boxShadow: '0 18px 55px rgba(22,39,60,.08)',
            }}
          >
            <strong style={{ color: '#c47b5b', letterSpacing: '.08em' }}>NABDJO</strong>
            <h1 style={{ margin: '16px 0 8px', fontSize: 22 }}>تعذّر تشغيل المنصة</h1>
            <p style={{ color: '#718096', fontSize: 14, lineHeight: 1.9 }}>
              حدث خطأ أثناء عرض الواجهة. أعد تحميل الصفحة، وإذا استمرت المشكلة أرسل لقطة لهذه الرسالة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                marginTop: 12,
                minHeight: 44,
                padding: '0 22px',
                border: 0,
                borderRadius: 9,
                background: '#e17b58',
                color: '#fff',
                font: 'inherit',
                cursor: 'pointer',
              }}
            >
              إعادة تحميل المنصة
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <React.StrictMode>
      <StartupErrorBoundary>
        <App />
      </StartupErrorBoundary>
    </React.StrictMode>,
  );
}
