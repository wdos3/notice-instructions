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
  listSavedInstructionPage,
  getSavedInstruction,
  exportSavedInstructions,
  importSavedInstructions,
  type SavedInstruction,
  type SavedInstructionPage,
} from './savedInstructions';

vi.mock('./savedInstructions', () => ({
  listSavedInstructionPage: vi.fn(),
  getSavedInstruction: vi.fn(),
  exportSavedInstructions: vi.fn(),
  importSavedInstructions: vi.fn(),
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
    checkedDocumentIds: [],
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
function page(
  entries: SavedInstruction[],
  unreadable: Array<{ id: string; message: string }> = [],
): SavedInstructionPage {
  return {
    entries: [
      ...entries.map((entry) => ({
        id: entry.id,
        createdAt: entry.createdAt,
        title: entry.result.analysis.document.title_english,
        synthetic: entry.result.synthetic,
        imageName: entry.imageName,
        thumbnail: entry.image,
        unreadableMessage: null,
      })),
      ...unreadable.map((entry) => ({
        id: entry.id,
        createdAt: '',
        title: 'Unreadable saved notice',
        synthetic: false,
        imageName: '',
        thumbnail: null,
        unreadableMessage: entry.message,
      })),
    ],
    total: entries.length + unreadable.length,
    nextCursor: null,
  };
}
const listMock = vi.mocked(listSavedInstructionPage);
const getMock = vi.mocked(getSavedInstruction);
const exportMock = vi.mocked(exportSavedInstructions);
const importMock = vi.mocked(importSavedInstructions);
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
  listMock.mockResolvedValue(page([newer, older]));
  getMock.mockImplementation(async (id) =>
    [newer, older].find((item) => item.id === id)!,
  );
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
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(newer));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('explains an empty library without displaying empty cards', async () => {
    listMock.mockResolvedValue(page([]));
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
    listMock.mockResolvedValue(page([newer]));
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
    listMock.mockResolvedValue(
      page([saved('escaped', hostileTitle, newer.createdAt)]),
    );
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
    let finishList: (entries: SavedInstructionPage) => void = () => undefined;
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
    await act(async () => finishList(page([newer])));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('keeps healthy entries available and lets unreadable records be deleted without opening them', async () => {
    listMock.mockResolvedValue(
      page(
        [newer],
        [
          {
            id: 'old-corrupt-entry',
            message:
              'This saved item is damaged. You can delete it and save the notice again.',
          },
        ],
      ),
    );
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

  it('loads thumbnails and metadata first, then fetches the full original only when opened', async () => {
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    await screen.findByRole('heading', {
      name: 'Prepare a research application',
    });
    expect(getMock).not.toHaveBeenCalled();
    expect(listMock).toHaveBeenCalledWith();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Open instructions: Prepare a research application',
      }),
    );
    await waitFor(() => expect(getMock).toHaveBeenCalledWith('newer'));
  });

  it('appends a page without duplicating notices after deletion or another tab changes the list', async () => {
    listMock.mockResolvedValueOnce({
      ...page([newer]),
      total: 2,
      nextCursor: { createdAt: newer.createdAt, id: newer.id },
    });
    listMock.mockResolvedValueOnce(page([newer, older]));
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await screen.findByRole('heading', { name: 'Attend the welcome event' });
    expect(
      screen.getAllByRole('button', { name: /Open instructions:/ }),
    ).toHaveLength(2);
    expect(listMock).toHaveBeenLastCalledWith({
      cursor: { createdAt: newer.createdAt, id: newer.id },
    });
    expect(getMock).not.toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it('retains cards and offers retry when a lazy original read fails', async () => {
    getMock.mockRejectedValueOnce(
      new Error('This saved notice is no longer here. Refresh the saved list.'),
    );
    const onOpen = vi.fn();
    render(<SavedInstructions onOpen={onOpen} onBack={vi.fn()} />);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Open instructions: Prepare a research application',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'no longer here',
    );
    expect(onOpen).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { name: 'Prepare a research application' }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Open instructions: Prepare a research application',
      }),
    );
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(newer));
  });

  it('downloads a backup only after local export succeeds', async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    exportMock.mockResolvedValue(
      new Blob(['{}'], { type: 'application/json' }),
    );
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    await screen.findByRole('heading', {
      name: 'Prepare a research application',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(screen.getByRole('status')).toHaveTextContent('original photos');
    click.mockRestore();
  });

  it('imports a selected JSON backup and refreshes the metadata list after commit', async () => {
    importMock.mockResolvedValue({ imported: 1 });
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    await screen.findByRole('heading', {
      name: 'Prepare a research application',
    });
    const file = new File(['{}'], 'backup.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Import VisNotice backup'), {
      target: { files: [file] },
    });
    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
    expect(importMock).toHaveBeenCalledWith(file);
    expect(screen.getByRole('status')).toHaveTextContent('1 notice imported');
  });

  it('retains the existing list after backup corruption without reporting an import', async () => {
    importMock.mockRejectedValue(
      new Error(
        'This is not a valid VisNotice backup. No notices were imported.',
      ),
    );
    render(<SavedInstructions onOpen={vi.fn()} onBack={vi.fn()} />);
    await screen.findByRole('heading', {
      name: 'Prepare a research application',
    });
    fireEvent.change(screen.getByLabelText('Import VisNotice backup'), {
      target: {
        files: [
          new File(['broken'], 'backup.json', { type: 'application/json' }),
        ],
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No notices were imported',
    );
    expect(listMock).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('heading', { name: 'Prepare a research application' }),
    ).toBeInTheDocument();
  });
});
