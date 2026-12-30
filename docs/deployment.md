# Deployment guide

## Private S3 storage

Use a dedicated general-purpose bucket with Block Public Access enabled, bucket owner enforced ownership and default encryption. Assign the server an IAM role through the AWS SDK default credential chain. Replace `YOUR_BUCKET` in this example role policy. The app needs object read and write operations, including HEAD via GetObject.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:GetObject"],
    "Resource": "arn:aws:s3:::YOUR_BUCKET/*"
  }]
}
```

For local Compose testing supply temporary credentials through the ignored `.env` file if the container has no role. Do not put credentials in the browser, Git, Docker build arguments or Vite environment variables.

Set the bucket CORS configuration to the exact UI origin. Replace the localhost example for deployment.

```json
[{
  "AllowedOrigins": ["http://localhost:3000"],
  "AllowedMethods": ["PUT"],
  "AllowedHeaders": ["content-type", "if-none-match"],
  "MaxAgeSeconds": 300
}]
```

1. The client requests a grant for a specific conversation, filename, MIME type and size.
2. The server validates membership and returns a 120-second signed PUT for a random object key. The signature binds length, content type and the write-once `If-None-Match: *` condition. The browser supplies Content-Length from the File object.
3. The client uploads directly to S3. When the message is sent, the server checks the uploader and conversation, verifies size and type through HEAD, and links the file once.
4. The download route verifies membership, DM participation and the message link before redirecting to a 60-second signed GET with attachment disposition.

Treat [presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) as bearer grants until expiry. Redact query strings in logs. Removing a member prevents new grants. Already issued URLs can remain usable until expiration. The server checks declared metadata. Content inspection and malware scanning are separate deployment tasks.

## Deployment checklist

- Run a single Node replica behind an HTTPS proxy with WebSocket upgrades for `/socket.io/`. Use an idle timeout above 60 seconds. Set `APP_ORIGIN=https://chat.example.com` and only set `TRUST_PROXY_HOPS=1` when one trusted proxy overwrites forwarded client IP headers and direct access is closed.
- Keep the local Compose database on its isolated network. For public production use an authenticated MongoDB deployment with TLS, least-privilege credentials, backups and tested restores. The included Compose configuration uses an unauthenticated internal database for local use.
- Set storage quotas, monitor costs, and reconcile old unlinked uploads against the messages collection. Preserve linked objects when cleaning up. Add malware scanning before accepting uploads from untrusted groups.
- Registration is open. Before public onboarding add email verification, account recovery and abuse controls suited to the audience. Define retention and access review policies. Keep the demo loopback-only.
- Presence and request limits are process-local. Add a shared Socket.IO adapter, shared presence and shared rate limiting before horizontal scaling. The current workspace limits are 100 members and 100 channels.
- Test with two accounts and a real private bucket. Check an allowed upload, a download, a denied third-party request, a reused PUT, and an expired URL. Confirm the app restarts with message history intact and the proxy returns a WebSocket upgrade. Check logs and the health endpoint.
