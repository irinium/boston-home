// The CAPTCHA widget in a WebView. Reports a fresh token, or null when it expires or fails.
import { useMemo } from 'react';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { type CaptchaConfig, captchaHtml, captchaMayLoad, parseCaptchaMessage } from './domain/captcha';

type Props = {
  config: CaptchaConfig;
  language: string;
  onToken: (token: string | null) => void;
  onError: () => void;
};

export function CaptchaWidget({ config, language, onToken, onError }: Props) {
  const html = useMemo(() => captchaHtml(config, language), [config, language]);

  const onMessage = (e: WebViewMessageEvent) => {
    const event = parseCaptchaMessage(e.nativeEvent.data);
    if (event?.type === 'token') onToken(event.token);
    else if (event?.type === 'expired') onToken(null);
    else if (event?.type === 'error') {
      onToken(null);
      onError();
    }
  };

  const mayLoad = (r: ShouldStartLoadRequest) => captchaMayLoad(config, r.url, r.isTopFrame ?? true);

  return (
    <WebView
      testID="captcha"
      source={{ html, baseUrl: config.origin }}
      originWhitelist={['https://*', 'about:*']}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={mayLoad}
      javaScriptEnabled
      // Nothing from the widget is kept between sessions.
      incognito
      cacheEnabled={false}
      allowFileAccess={false}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      style={{ height: 80, backgroundColor: 'transparent' }}
    />
  );
}
