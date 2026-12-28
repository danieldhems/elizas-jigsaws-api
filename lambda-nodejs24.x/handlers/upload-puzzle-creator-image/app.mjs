import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { PutCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { fileTypeFromBuffer } from 'file-type';
import { v4 as uuid } from 'uuid';
import Sharp from 'sharp';
import { getEventBody, jsonCorsResponse } from 'utils';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

export const lambdaHandler = async (event) => {
    const payload = getEventBody(event);

    const {
        userId,
        imageBase64,
        viewportWidth,
        viewportHeight
    } = payload;

    try {
        if (!viewportWidth || parseInt(viewportWidth) === Number.isNaN()) {
            throw new Error("LambdaHandler error: viewportWidth was either not provided, or couldn't be converted to a number");
        }

        if (!viewportHeight || parseInt(viewportHeight) === Number.isNaN()) {
            throw new Error("LambdaHandler error: viewportHeight was either not provided, or couldn't be converted to a number");
        }

        const buffer = Buffer.from(imageBase64, 'base64');
        const sharpInstance = new Sharp(buffer);

        // Generate an image for the puzzle preview
        let targetWidth = null, targetHeight = null;

        if (vWidth < vHeight) {
            targetWidth = Math.floor(vWidth / 2);
        } else if (vHeight < vWidth) {
            targetHeight = Math.floor(vHeight / 2);
        } else if (vWidth === vHeight) {
            targetHeight = Math.floor(vHeight / 2);
        }

        const puzzlePreviewImageBuffer = await sharpInstance.resize(targetWidth, targetHeight).toBuffer();

        const resized = await sharpInstance.resize(200).png().toBuffer();

        const fileInfo = await fileTypeFromBuffer(buffer);
        const fileName = uuid();
        const fileNameWithExt = `${fileName}.${fileInfo.ext}`;

        const bucketName = 'elizas-jigsaws/user-library-images-744585747743-eu-west-2-an';

        const client = new S3Client();

        const S3OrigFileKey = `orig_${fileNameWithExt};`
        let S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3OrigFileKey,
            Body: buffer,
        });

        await client.send(S3PutCommand);

        const S3PuzzleCreatorPreviewFileKey = `puzzle_creator_preview_${fileNameWithExt}`;
        S3PutCommand = new PutObjectCommand({
            Bucket: bucketName,
            Key: S3PuzzleCreatorPreviewFileKey,
            Body: resized,
        });

        await client.send(S3PutCommand);

        const s3OrigUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3OrigFileKey}`;
        const s3PuzzleCreatorPreviewUrl = `https://${bucketName}.s3.eu-west-2.amazonaws.com/${S3PuzzleCreatorPreviewFileKey}`;

        const dynamoPutCommand = new PutCommand({
            TableName: 'ElizasJigsaws_UserLibraryImages',
            Item: {
                Id: uuid(),
                UserId: userId,
                ImageName: fileNameWithExt,
                S3OriginalImageUrl: s3OrigUrl,
                s3PuzzleCreatorPreviewUrl: s3PuzzleCreatorPreviewUrl,
                DateCreated: new Date().toUTCString()
            },
        });

        await docClient.send(dynamoPutCommand);

        const responseData = {
            message: 'Image uploaded successfully',
            origImageUrl: s3OrigUrl,
            galleryImageUrl: s3GalleryUrl,
        };

        return jsonCorsResponse(200, responseData);
    } catch (e) {
        console.error(e)
        return {
            statusCode: 501,
            headers: {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Methods': 'POST',
            },
            body: JSON.stringify({
                message: 'The handler threw an error',
            }),
        }
    }

};