// Public address of a product image. The version makes browsers fetch the
// new picture after it is replaced instead of a cached one.
function productImageUrl(productId, updatedAt) {
    return `/api/catalogue/products/${encodeURIComponent(productId)}/image?v=${new Date(updatedAt).getTime()}`;
}

// Width in pixels of the thumbnails: sharp in the catalogue cards on
// high-density screens, a few tens of kilobytes instead of a few hundred.
const THUMBNAIL_WIDTH = 480;

// Address of its thumbnail, with the same version.
function productThumbnailUrl(productId, updatedAt) {
    return `/api/catalogue/products/${encodeURIComponent(productId)}/image/thumbnail?v=${new Date(updatedAt).getTime()}`;
}

module.exports = productImageUrl;
module.exports.productThumbnailUrl = productThumbnailUrl;
module.exports.THUMBNAIL_WIDTH = THUMBNAIL_WIDTH;
