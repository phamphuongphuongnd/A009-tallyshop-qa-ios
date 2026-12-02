import { Component, type ReactNode } from 'react';
import { View } from 'react-native';

import { Content, ErrorCard } from '@/ui';

/**
 * §5.0 "Something went wrong reading your data." [Try again] — a DB read that throws inside a live query lands here
 * instead of crashing the tab. Try again re-renders the children (the query runs again).
 */
export class ReadErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (__DEV__) console.warn('[2D] read error', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ paddingTop: 16 }}>
        <Content>
          <ErrorCard onRetry={() => this.setState({ failed: false })} />
        </Content>
      </View>
    );
  }
}
