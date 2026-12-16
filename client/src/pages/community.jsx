import React, { useState, useEffect } from "react";
import Loading from "./Loading";
import { useAppContext } from "../context/AppContext";
import toast from "react-hot-toast";

const COMMUNITY_CACHE_KEY = "tm_community_images";

function readCachedImages() {
  try {
    const raw = sessionStorage.getItem(COMMUNITY_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

const Community = () => {
  const cachedInitial = readCachedImages();
  const [images, setImages] = useState(cachedInitial);
  const [loading, setLoading] = useState(cachedInitial.length === 0);
  const { axios } = useAppContext();

  const fetchImages = async () => {
    try {
      const { data } = await axios.get("/api/user/published-images");

      if (data.success) {
        setImages(data.images);
        try {
          sessionStorage.setItem(COMMUNITY_CACHE_KEY, JSON.stringify(data.images));
        } catch {
          // Ignore storage quota errors
        }
      } else {
        toast.error(data.message);
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchImages();
  }, []);

  if (loading) return <Loading />;

  return (
    <div className="p-6 pt-12 xl:px-12 2xl:px-20 w-full mx-auto h-full overflow-y-scroll">
      <h2 className="text-xl font-semibold mb-6 text-gray-800 dark:text-emerald-100">
        Community Images
      </h2>

      {images.length > 0 ? (
        <div className="flex flex-wrap max-sm:justify-center gap-5">
          {images.map((item, index) => (
            <a
              key={item.imageUrl || index}
              href={item.imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="relative group block rounded-lg overflow-hidden
                         border border-gray-200 dark:border-emerald-700
                         shadow-sm hover:shadow-md transition-shadow duration-300"
            >
              <img
                src={item.imageUrl}
                alt="Community generated"
                loading="lazy"
                decoding="async"
                className="w-full h-40 md:h-50 2xl:h-62 object-cover
                           group-hover:scale-105 transition-transform duration-300 ease-in-out"
              />

              <p
                className="absolute bottom-0 right-0 text-xs bg-black/50
                           backdrop-blur text-white px-4 py-1 rounded-tl-xl opacity-0
                           group-hover:opacity-100 transition duration-300"
              >
                Generated Image
              </p>
            </a>
          ))}
        </div>
      ) : (
        <p className="text-center text-gray-600 dark:text-emerald-200 mt-10">
          No images available.
        </p>
      )}
    </div>
  );
};

export default Community;
