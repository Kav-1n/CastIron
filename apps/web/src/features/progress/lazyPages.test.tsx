import { render, screen } from '@testing-library/react';
import { Component, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { lazyPage } from './lazyPages';

class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <p>failed</p> : this.props.children;
  }
}

describe('lazyPage', () => {
  it('renders the loaded component', async () => {
    const Page = lazyPage(() => Promise.resolve({ default: () => <p>loaded</p> }));
    render(<Page />);
    expect(await screen.findByText('loaded')).toBeInTheDocument();
  });

  it('swaps in a fresh lazy after a failed load so the next mount can succeed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let calls = 0;
    const Page = lazyPage(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({ default: () => <p>second try</p> });
    });
    const first = render(
      <Catch>
        <Page />
      </Catch>,
    );
    expect(await screen.findByText('failed')).toBeInTheDocument();
    first.unmount();
    render(
      <Catch>
        <Page />
      </Catch>,
    );
    expect(await screen.findByText('second try')).toBeInTheDocument();
    expect(calls).toBe(2);
    vi.restoreAllMocks();
  });
});
