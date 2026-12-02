import { NextRequest, NextResponse } from 'next/server';
import { uploadConversationFile } from '@/backend/record_conversation/uploadService';
import { getCompanyScope } from '@/lib/services/access-scope';

/**
 * POST /api/record-conversation/upload
 * Endpoint untuk upload berkas percakapan / meeting note.
 * Menerima FormData dengan key 'file'.
 * Mengembalikan metadata berkas yang siap disisipkan ke tabel a2_conversation_files.
 */
export async function POST(request: NextRequest) {
  try {
    const scope = await getCompanyScope();
    if (!scope) {
      return NextResponse.json({ success: false, error: 'Please sign in to continue.' }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const channelRaw = formData.get('channel');
    const channelType = typeof channelRaw === 'string' ? channelRaw : null;

    if (!file) {
      return NextResponse.json(
        {
          success: false,
          error: 'No file uploaded. Key "file" is required in FormData.',
        },
        { status: 400 }
      );
    }

    const result = await uploadConversationFile(file, channelType, request.signal);

    if (result.aborted || request.signal.aborted) {
      return NextResponse.json(
        {
          success: false,
          aborted: true,
          error: 'Upload cancelled by client.',
        },
        { status: 499 }
      );
    }

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Failed to process file upload',
        },
        { status: result.statusCode || 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: result.data,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('Error in POST /api/record-conversation/upload:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Internal Server Error',
      },
      { status: 500 }
    );
  }
}
