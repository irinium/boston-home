// A stand-in for react-native-webview: buttons that post the messages the CAPTCHA page would.
import { Pressable, Text, View } from 'react-native';

type Props = {
  onMessage: (e: { nativeEvent: { data: string } }) => void;
  onShouldStartLoadWithRequest: (r: { url: string; isTopFrame?: boolean }) => boolean;
  source: { html: string; baseUrl: string };
};

/** Called with the props of every render; the tests read the last call. */
export const webViewRendered = jest.fn((_props: Props) => {});
let issued = 0;

export function WebView(props: Props) {
  webViewRendered(props);
  const post = (m: unknown) => props.onMessage({ nativeEvent: { data: JSON.stringify(m) } });
  return (
    <View>
      <Pressable onPress={() => post({ type: 'token', token: `tok-${++issued}` })}>
        <Text>captcha: solve</Text>
      </Pressable>
      <Pressable onPress={() => post({ type: 'expired' })}>
        <Text>captcha: expire</Text>
      </Pressable>
      <Pressable onPress={() => post({ type: 'error' })}>
        <Text>captcha: fail</Text>
      </Pressable>
    </View>
  );
}

export const resetCaptchaTokens = () => {
  issued = 0;
};
