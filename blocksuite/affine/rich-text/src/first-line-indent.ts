import { ParagraphBlockModel } from '@blocksuite/affine-model';
import { DocModeProvider } from '@blocksuite/affine-shared/services';
import { matchModels } from '@blocksuite/affine-shared/utils';
import type { BlockStdScope } from '@blocksuite/std';
import type { BlockModel } from '@blocksuite/store';

export function canToggleFirstLineIndent(
  std: BlockStdScope,
  model?: BlockModel
): model is ParagraphBlockModel {
  return (
    !std.store.readonly &&
    std.getOptional(DocModeProvider)?.getEditorMode() !== 'edgeless' &&
    !!model &&
    matchModels(model, [ParagraphBlockModel]) &&
    model.props.type === 'text'
  );
}

export function toggleFirstLineIndent(std: BlockStdScope, model?: BlockModel) {
  if (!canToggleFirstLineIndent(std, model)) return false;
  std.store.captureSync();
  std.store.updateBlock(model, {
    firstLineIndent: !model.props.firstLineIndent,
  });
  return true;
}
