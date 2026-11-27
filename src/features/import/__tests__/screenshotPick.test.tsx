/**
 * After choosing photos, reading them takes a moment on a phone: the screen
 * shows a "preparing" tile for each one, then the thumbnails.
 */
import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ScreenshotPicker } from '../ScreenshotPicker';
import { useScreenshotPick } from '../useScreenshotPick';
import { pickImages, type PickedImage, type PickResult } from '@/services/images';

jest.mock('@/services/images', () => ({ pickImages: jest.fn() }));

const shot = (n: number): PickedImage => ({ uri: `file:///shot${n}.jpg`, width: 738, height: 1600, input: { mediaType: 'image/jpeg', data: '/9j/x' } });

function Harness({ max = 4 }: { max?: number }): React.ReactElement {
  const [images, setImages] = useState<PickedImage[]>([]);
  const { add, preparing } = useScreenshotPick(max, images.length, setImages);
  return <ScreenshotPicker max={max} images={images} onAdd={() => void add()} preparing={preparing} onRemove={() => undefined} />;
}

it('shows a preparing tile per chosen photo, then the thumbnails', async () => {
  let finish: (r: PickResult) => void = () => undefined;
  jest.mocked(pickImages).mockImplementation((_max, onPicked) => {
    onPicked?.(2);
    return new Promise((resolve) => (finish = resolve));
  });
  render(<Harness />);
  fireEvent.press(screen.getByTestId('pick-screenshots'));
  expect(await screen.findAllByLabelText('Preparing screenshot…')).toHaveLength(2);
  // No add tile while they're read: a second picker can't open over the first.
  expect(screen.queryByLabelText('Add more screenshots')).toBeNull();

  await act(async () => finish({ ok: true, images: [shot(1), shot(2)] }));
  expect(screen.queryByLabelText('Preparing screenshot…')).toBeNull();
  expect(screen.getByLabelText('Screenshot 1')).toBeTruthy();
  expect(screen.getByLabelText('Screenshot 2')).toBeTruthy();
  expect(screen.getByLabelText('Add more screenshots')).toBeTruthy();
});

it('a cancelled picker leaves the screen as it was', async () => {
  jest.mocked(pickImages).mockResolvedValue({ ok: false, reason: 'cancelled', message: '' });
  render(<Harness />);
  await act(async () => fireEvent.press(screen.getByTestId('pick-screenshots')));
  expect(screen.getByTestId('pick-screenshots')).toBeTruthy();
  expect(screen.queryByLabelText('Preparing screenshot…')).toBeNull();
});

it('a second tap while photos are read opens nothing', async () => {
  let finish: (r: PickResult) => void = () => undefined;
  jest.mocked(pickImages).mockReset().mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  render(<Harness />);
  fireEvent.press(screen.getByTestId('pick-screenshots'));
  fireEvent.press(screen.getByTestId('pick-screenshots'));
  expect(pickImages).toHaveBeenCalledTimes(1);
  await act(async () => finish({ ok: false, reason: 'cancelled', message: '' }));
});
