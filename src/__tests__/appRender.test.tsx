import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import * as envModule from '../config/env';
import App from '../App';

describe('JEVORA Application Shell', () => {
  it('renders JEVORA brand, Google login, AI chatbot launcher, and opens AI assistant dialog', async () => {
    vi.spyOn(envModule, 'getEnvConfig').mockReturnValue({
      supabaseUrl: '',
      supabaseAnonKey: '',
      isSupabaseConfigured: false,
      osrmBaseUrl: 'https://router.project-osrm.org',
      nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
      paymentGatewayProvider: 'razorpay',
      paymentGatewayPublicKey: '',
      vapidPublicKey: '',
    });

    render(<App />);
    const brands = await screen.findAllByText('JEVORA');
    expect(brands.length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/PAY FAIR\./i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Per-Ride Commission')).toBeInTheDocument();
    expect(screen.getByText('Our Services')).toBeInTheDocument();
    expect(screen.getByText('Safety for Every Journey')).toBeInTheDocument();
    expect(screen.getByText('About JEVORA Mobility')).toBeInTheDocument();
    expect(screen.getByText('You Can Reach Us Here')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
    expect(screen.getByText(/Backend Credentials Required/i)).toBeInTheDocument();

    const launcher = screen.getByRole('button', { name: /Open JEVORA AI Chatbot/i });
    expect(launcher).toBeInTheDocument();
    fireEvent.click(launcher);

    expect(screen.getByRole('dialog', { name: /JEVORA AI Assistant/i })).toBeInTheDocument();
    expect(screen.getByText('JEVORA Assist')).toBeInTheDocument();
  });
});
