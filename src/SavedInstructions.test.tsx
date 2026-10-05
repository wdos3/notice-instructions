// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import { SavedInstructions } from './components/SavedInstructions';
import {
  deleteSavedInstruction,
  listSavedInstructions,
  type SavedInstruction,
  type SavedLibrary,
} from './savedInstructions';

vi.mock('./savedInstructions', () => ({
  listSavedInstructions: vi.fn(),
  deleteSavedInstruction: vi.fn(),
}));

function saved(id: string, title: string, createdAt: string): SavedInstruction {
  const analysis = structuredClone(demos[0].analysis);
  analysis.document.title_english = title;
  return {
    id,
    createdAt,
    result: { analysis, debug: null, synthetic: false },
    image: new Blob(['original photo'], { type: 'image/png' }),
    imageName: `${id}.png`,
  };
}

const newer = saved(
  'newer',
  'Prepare a research application',
  '2026-10-05T08:05:00.000Z',
);
const older = saved(
  'older',
  'Attend the welcome event',
  '2026-10-04T07:20:00.000Z',
);
const listMock = vi.mocked(listSavedInstructions);
const deleteMock = vi.mocked(deleteSavedInstruction);

beforeEach(() => {
  let urlId = 0;
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => `blob:saved-${++urlId}`);
      static revokeObjectURL = vi.fn();
    },
  );
  listMock.mockResolvedValue({ entries: [newer, older], unreadable: [] });
  deleteMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('saved instructions library', () => {
  it('shows newest entries with their original photo preview, save time, and open/delete actions', async () => {
    const onOpen = vi.fn();
    const onBack = vi.fn();
    const { container } = render(
      <SavedInstructions onOpen={onOpen} onBack={onBack} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading saved instructions',
    );
    await screen.findByRole('heading', {
      name: newer.result.analysis.document.title_english,
    });
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((node) => node.textContent),
    ).toEqual(['Prepare a research application', 'Attend the welcome event']);
    expect(
      screen.getByAltText('Original notice: Prepare a research application'),
    ).toHaveAttribute('src', 'blob:saved-1');
    expect(URL.createObjectURL).toHaveBeenCalledWith(newer.image);
    expect(container.querySelector('time')).toHaveAttribute(
      'dateTime',
      newer.createdAt,
    );
    expect(screen.getByText('2 saved')).toBeInTheDocument();
    expect(screen.getByText(/Saved on this device/)).toHaveTextContent(
      'Clearing browser data removes them.',
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Open instructions: Prepare a research application',
      }),
    );
    expect(onOpen).toHaveBeenCalledWith(newer);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('explains an empty library without displaying empty cards', async () => {
    listMock.mockResolvedValue({ entries: [], unreadable: [] });
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    expect(
      await screen.findByRole('heading', {
        name: 'No saved instructions yet.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/choose Save instructions/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Delete saved instructions/ }),
    ).not.toBeInTheDocument();
  });

  it('shows a storage error and retries loading without claiming success', async () => {
    listMock.mockRejectedValueOnce(
      new Error(
        'This browser cannot open saved instructions. Please try again.',
      ),
    );
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This browser cannot open saved instructions',
    );
    expect(
      screen.queryByRole('heading', {
        name: newer.result.analysis.document.title_english,
      }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', {
        name: newer.result.analysis.document.title_english,
      }),
    ).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('waits for deletion to succeed, removes just that entry, and notifies its id', async () => {
    let finishDelete: () => void = () => undefined;
    deleteMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishDelete = resolve;
        }),
    );
    const onChanged = vi.fn();
    render(
      <SavedInstructions
        onOpen={vi.fn()}
        onBack={vi.fn()}
        onChanged={onChanged}
      />,
    );
    const removeButton = await screen.findByRole('button', {
      name: 'Delete saved instructions: Prepare a research application',
    });
    fireEvent.click(removeButton);
    expect(removeButton).toBeDisabled();
    expect(removeButton).toHaveTextContent('Deleting…');
    expect(
      screen.getByRole('heading', { name: 'Prepare a research application' }),
    ).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await act(async () => finishDelete());
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', {
          name: 'Prepare a research application',
        }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole('heading', { name: 'Attend the welcome event' }),
    ).toBeInTheDocument();
    expect(deleteMock).toHaveBeenCalledWith('newer');
    expect(onChanged).toHaveBeenCalledWith('newer');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved-1');
    expect(screen.getByText('1 saved')).toBeInTheDocument();
  });

  it('keeps the saved item when deletion fails and allows trying again', async () => {
    listMock.mockResolvedValue({ entries: [newer], unreadable: [] });
    deleteMock.mockRejectedValueOnce(
      new Error('Saved instructions could not be deleted. Try again.'),
    );
    const onChanged = vi.fn();
    render(
      <SavedInstructions
        onOpen={vi.fn()}
        onBack={vi.fn()}
        onChanged={onChanged}
      />,
    );
    const removeButton = await screen.findByRole('button', {
      name: 'Delete saved instructions: Prepare a research application',
    });
    fireEvent.click(removeButton);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'could not be deleted',
    );
    expect(
      screen.getByRole('heading', { name: 'Prepare a research application' }),
    ).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    expect(removeButton).toBeEnabled();
    fireEvent.click(removeButton);
    expect(
      await screen.findByRole('heading', {
        name: 'No saved instructions yet.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('escapes saved titles instead of rendering markup', async () => {
    const hostileTitle = '<img src=x onerror=alert(1)>';
    listMock.mockResolvedValue({
      entries: [saved('escaped', hostileTitle, newer.createdAt)],
      unreadable: [],
    });
    const { container } = render(
      <SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />,
    );
    expect(
      await screen.findByRole('heading', { name: hostileTitle }),
    ).toBeInTheDocument();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(
      screen.getByAltText(`Original notice: ${hostileTitle}`),
    ).toBeInTheDocument();
  });

  it('releases original photo URLs when the library closes', async () => {
    const view = render(
      <SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />,
    );
    await screen.findByRole('heading', {
      name: 'Prepare a research application',
    });
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved-1');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved-2');
  });

  it('does not create photo URLs for a list that resolves after the library has closed', async () => {
    let finishList: (entries: SavedLibrary) => void = () => undefined;
    listMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishList = resolve;
        }),
    );
    const view = render(
      <SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />,
    );
    view.unmount();
    await act(async () => finishList({ entries: [newer], unreadable: [] }));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('keeps healthy entries available and lets unreadable records be deleted without opening them', async () => {
    listMock.mockResolvedValue({
      entries: [newer],
      unreadable: [
        {
          id: 'old-corrupt-entry',
          message:
            'This saved item is damaged. You can delete it and save the notice again.',
        },
      ],
    });
    const onOpen = vi.fn();
    const onChanged = vi.fn();
    render(
      <SavedInstructions
        onOpen={onOpen}
        onBack={vi.fn()}
        onChanged={onChanged}
      />,
    );
    expect(
      await screen.findByRole('region', { name: 'Unreadable saved items' }),
    ).toHaveTextContent('This saved item is damaged.');
    expect(
      screen.getByRole('heading', { name: 'Prepare a research application' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /Open instructions:/ }),
    ).toHaveLength(1);
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete unreadable saved item 1' }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'Unreadable saved items' }),
      ).not.toBeInTheDocument(),
    );
    expect(deleteMock).toHaveBeenCalledWith('old-corrupt-entry');
    expect(onChanged).toHaveBeenCalledWith('old-corrupt-entry');
    expect(onOpen).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { name: 'Prepare a research application' }),
    ).toBeInTheDocument();
  });
});
