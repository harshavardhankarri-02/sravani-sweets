
import { useState, useEffect, useRef } from "react";
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  ClipboardList,
  Users,
  IndianRupee,
  TrendingUp,
  Bell,
  Search,
  Plus,
  CheckCircle,
  AlertTriangle,
  LogOut,
  Pencil,
  Trash2,
  X,
  RefreshCw,
} from "lucide-react";

import { supabase } from "../lib/supabase";
import "./Admin.css";

const orderStatuses = [
  "Pending",
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled",
];

const revenueOrderStatuses = new Set([
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
]);

const salesPeriods = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageSize = 10 * 1024 * 1024;

const navigation = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Products", icon: ShoppingBag },
  { name: "Orders", icon: ClipboardList },
  { name: "Inventory", icon: Package },
  { name: "Customers", icon: Users },
  { name: "Sales Reports", icon: TrendingUp },
];

const emptyProduct = {
  name: "",
  category: "Traditional Sweets",
  description: "",
  price: "",
  discountPrice: "",
  stock: "",
  isAvailable: true,
  isFeatured: false,
};

const optimizeProductImage = async (file) => {
  if (typeof createImageBitmap !== "function") return file;

  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));

  const context = canvas.getContext("2d");
  if (!context) {
    image.close();
    return file;
  }

  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const optimizedBlob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.82)
  );

  if (
    !optimizedBlob ||
    !allowedImageTypes.has(optimizedBlob.type) ||
    optimizedBlob.size >= file.size
  ) {
    return file;
  }

  const extension = optimizedBlob.type === "image/webp" ? "webp" : "png";
  return new File([optimizedBlob], `product-${Date.now()}.${extension}`, {
    type: optimizedBlob.type,
  });
};

const getProductImagePath = (imageUrl) => {
  if (!imageUrl) return null;

  try {
    const marker = "/storage/v1/object/public/product-images/";
    const pathname = new URL(imageUrl).pathname;
    const markerIndex = pathname.indexOf(marker);

    return markerIndex === -1
      ? null
      : decodeURIComponent(pathname.slice(markerIndex + marker.length));
  } catch {
    return null;
  }
};

function Admin() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");

  const [activePage, setActivePage] = useState("Dashboard");
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [customerSearch, setCustomerSearch] = useState("");
  const [ordersCustomerPhone, setOrdersCustomerPhone] = useState("");
  const [salesPeriod, setSalesPeriod] = useState("30d");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);

  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersRealtimeStatus, setOrdersRealtimeStatus] = useState("offline");
  const [ordersLastUpdated, setOrdersLastUpdated] = useState(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);

  const [productError, setProductError] = useState("");
  const [productMessage, setProductMessage] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orderMessage, setOrderMessage] = useState("");

  const [newProduct, setNewProduct] = useState(emptyProduct);
  const orderChangeVersion = useRef(0);

  useEffect(() => {
    if (!imagePreviewUrl?.startsWith("blob:")) return undefined;
    return () => URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  // AUTHENTICATION
  useEffect(() => {
    let mounted = true;

    const checkSession = async () => {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) setAuthError(error.message);

      setSession(data?.session ?? null);
      setAuthLoading(false);
    };

    checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (mounted) setSession(newSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // LOGIN
  const handleLogin = async (event) => {
    event.preventDefault();
    setAuthError("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) setAuthError(error.message);
  };

  // LOGOUT
  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) alert(error.message);
  };

  // LOAD PRODUCTS
  const fetchProducts = () =>
    supabase
      .from("products")
      .select("*")
      .order("id", { ascending: true });

  const fetchOrders = async () => {
    const pageSize = 1000;
    const allOrders = [];

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (error) return { data: null, error };

      const page = data ?? [];
      allOrders.push(...page);

      if (page.length < pageSize) {
        return { data: allOrders, error: null };
      }
    }
  };

  const loadProducts = async () => {
    setLoadingProducts(true);
    setProductError("");

    try {
      const { data, error } = await fetchProducts();

      if (error) {
        setProductError(error.message);
      } else {
        setProducts(data ?? []);
      }
    } catch (error) {
      setProductError(
        error instanceof Error ? error.message : "Unable to load products."
      );
    } finally {
      setLoadingProducts(false);
    }
  };

  const loadOrders = async () => {
    setLoadingOrders(true);
    setOrderError("");

    try {
      const { data, error } = await fetchOrders();

      if (error) {
        setOrderError(error.message);
      } else {
        setOrders(data ?? []);
        setOrdersLastUpdated(new Date().toISOString());
      }
    } catch (error) {
      setOrderError(
        error instanceof Error ? error.message : "Unable to load orders."
      );
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (!session) return;

    let active = true;
    const initialOrderVersion = orderChangeVersion.current;

    const loadInitialData = async () => {
      const [productResult, orderResult] = await Promise.all([
        fetchProducts(),
        fetchOrders(),
      ]);

      if (!active) return;

      if (productResult.error) {
        setProductError(productResult.error.message);
      } else {
        setProducts(productResult.data ?? []);
      }
      setLoadingProducts(false);

      if (orderResult.error) {
        setOrderError(orderResult.error.message);
      } else {
        let latestOrders = orderResult.data ?? [];

        if (initialOrderVersion !== orderChangeVersion.current) {
          const refreshedOrders = await fetchOrders();
          if (refreshedOrders.error) {
            setOrderError(refreshedOrders.error.message);
          } else {
            latestOrders = refreshedOrders.data ?? [];
          }
        }

        setOrders(latestOrders);
        setOrdersLastUpdated(new Date().toISOString());
      }
      setLoadingOrders(false);
    };

    loadInitialData().catch((error) => {
      if (!active) return;

      const message =
        error instanceof Error ? error.message : "Unable to load admin data.";
      setProductError(message);
      setOrderError(message);
      setLoadingProducts(false);
      setLoadingOrders(false);
    });

    return () => {
      active = false;
    };
  }, [session]);

  useEffect(() => {
    if (!session) return undefined;

    let active = true;

    const channel = supabase
      .channel(`admin-orders-${session.user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        (payload) => {
          if (!active) return;

          orderChangeVersion.current += 1;

          if (payload.eventType === "DELETE") {
            setOrders((previous) =>
              previous.filter((order) => order.id !== payload.old.id)
            );
          } else {
            const changedOrder = payload.new;
            setOrders((previous) =>
              [changedOrder, ...previous.filter((order) => order.id !== changedOrder.id)]
                .sort(
                  (left, right) =>
                    new Date(right.created_at) - new Date(left.created_at)
                )
            );
          }

          setOrdersLastUpdated(new Date().toISOString());
        }
      )
      .subscribe((status, error) => {
        if (!active) return;

        setOrdersRealtimeStatus(
          status === "SUBSCRIBED"
            ? "live"
            : status === "CHANNEL_ERROR" || status === "TIMED_OUT"
              ? "offline"
              : "connecting"
        );

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT"
        ) {
          setOrderError(
            error?.message ||
              "Live order updates are unavailable. Use Refresh to sync the report."
          );
          return;
        }

        if (status === "SUBSCRIBED") {
          const versionAtRefresh = orderChangeVersion.current;

          fetchOrders()
            .then(({ data, error: refreshError }) => {
              if (!active) return;
              if (refreshError) {
                setOrderError(refreshError.message);
              } else if (versionAtRefresh === orderChangeVersion.current) {
                setOrders(data ?? []);
                setOrdersLastUpdated(new Date().toISOString());
              }
            })
            .catch((refreshError) => {
              if (!active) return;
              setOrderError(
                refreshError instanceof Error
                  ? refreshError.message
                  : "Unable to sync live order data."
              );
            });
        }
      });

    return () => {
      active = false;
      setOrdersRealtimeStatus("offline");
      supabase.removeChannel(channel);
    };
  }, [session]);

  const updateOrderStatus = async (order, status) => {
    setOrderError("");
    setOrderMessage("");
    setUpdatingOrderId(order.id);

    try {
      const { data, error } = await supabase
        .from("orders")
        .update({ status })
        .eq("id", order.id)
        .select()
        .maybeSingle();

      if (error) {
        setOrderError(error.message);
      } else if (!data) {
        setOrderError(
          "Order status was not updated. Check that this admin account has permission."
        );
      } else {
        setOrders((previous) =>
          previous.map((item) => (item.id === order.id ? data : item))
        );
        setOrderMessage(`${data.order_number} status updated to ${status}.`);
      }
    } catch (error) {
      setOrderError(
        error instanceof Error ? error.message : "Unable to update order status."
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // RESET FORM
  const resetForm = () => {
    setNewProduct(emptyProduct);
    setEditingProduct(null);
    setSelectedImageFile(null);
    setImagePreviewUrl(null);
    setRemoveImage(false);
    setShowAddForm(false);
  };

  const chooseProductImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    if (!allowedImageTypes.has(file.type)) {
      setProductError("Choose a JPG, PNG, or WEBP image.");
      return;
    }

    if (file.size > maxImageSize) {
      setProductError("Product images must be 10 MB or smaller.");
      return;
    }

    setProductError("");
    setSelectedImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setRemoveImage(false);
  };

  const saveProduct = async (event) => {
    event.preventDefault();

    setProductError("");
    setProductMessage("");

    const price = Number(newProduct.price);
    const stock = Number(newProduct.stock);
    const discountPrice =
      newProduct.discountPrice.trim() === ""
        ? null
        : Number(newProduct.discountPrice);

    if (
      !newProduct.name.trim() ||
      !newProduct.category.trim() ||
      newProduct.price === "" ||
      newProduct.stock === "" ||
      !Number.isFinite(price) ||
      !Number.isFinite(stock) ||
      price < 0 ||
      stock < 0 ||
      (discountPrice !== null &&
        (!Number.isFinite(discountPrice) ||
          discountPrice < 0 ||
          discountPrice > price))
    ) {
      setProductError(
        "Enter valid product details. A discount price must be between zero and the regular price."
      );
      return;
    }

    setSavingProduct(true);
    let uploadedImagePath = null;

    try {
      let imageUrl = editingProduct?.image_url ?? null;

      if (selectedImageFile) {
        const optimizedImage = await optimizeProductImage(selectedImageFile);
        const extension =
          optimizedImage.type === "image/webp"
            ? "webp"
            : optimizedImage.type === "image/png"
              ? "png"
              : "jpg";
        uploadedImagePath = `products/${crypto.randomUUID()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(uploadedImagePath, optimizedImage, {
            cacheControl: "3600",
            contentType: optimizedImage.type,
          });

        if (uploadError) throw uploadError;

        imageUrl = supabase.storage
          .from("product-images")
          .getPublicUrl(uploadedImagePath).data.publicUrl;
      } else if (removeImage) {
        imageUrl = null;
      }

      const productData = {
        name: newProduct.name.trim(),
        category: newProduct.category.trim(),
        description: newProduct.description.trim(),
        price,
        discount_price: discountPrice,
        image_url: imageUrl,
        stock,
        stock_quantity: stock,
        is_available: newProduct.isAvailable,
        is_featured: newProduct.isFeatured,
      };

      const result = editingProduct
        ? await supabase
          .from("products")
          .update(productData)
          .eq("id", editingProduct.id)
          .select()
          .maybeSingle()
        : await supabase
          .from("products")
          .insert([productData])
          .select()
          .single();

      if (result.error) {
        throw result.error;
      }

      if (!result.data) {
        throw new Error(
          "Product was not saved. It may no longer exist, or Supabase Row Level Security may block this admin account."
        );
      }

      const previousImagePath = getProductImagePath(editingProduct?.image_url);
      let cleanupWarning = "";

      if (
        previousImagePath &&
        previousImagePath !== uploadedImagePath &&
        (selectedImageFile || removeImage)
      ) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from("product-images")
            .remove([previousImagePath]);
          if (cleanupError) {
            cleanupWarning = ` The previous image could not be removed: ${cleanupError.message}`;
          }
        } catch (cleanupError) {
          cleanupWarning = ` The previous image could not be removed: ${
            cleanupError instanceof Error
              ? cleanupError.message
              : "Unknown storage error."
          }`;
        }
      }

      setProducts((previous) =>
        editingProduct
          ? previous.map((item) => (item.id === result.data.id ? result.data : item))
          : [...previous, result.data]
      );
      setProductMessage(
        `${editingProduct ? "Product updated" : "Product added"} successfully!${cleanupWarning}`
      );
      resetForm();
    } catch (error) {
      let message =
        error instanceof Error ? error.message : "Unable to save the product.";

      if (uploadedImagePath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from("product-images")
            .remove([uploadedImagePath]);
          if (cleanupError) {
            message += ` The newly uploaded image could not be removed: ${cleanupError.message}`;
          }
        } catch (cleanupError) {
          message += ` The newly uploaded image could not be removed: ${
            cleanupError instanceof Error
              ? cleanupError.message
              : "Unknown storage error."
          }`;
        }
      }

      setProductError(message);
    } finally {
      setSavingProduct(false);
    }
  };

  const startEditing = (product) => {
    setEditingProduct(product);

    setNewProduct({
      name: product.name ?? "",
      category: product.category ?? "Traditional Sweets",
      description: product.description ?? "",
      price: String(product.price ?? ""),
      discountPrice:
        product.discount_price == null ? "" : String(product.discount_price),
      stock: String(product.stock_quantity ?? product.stock ?? ""),
      isAvailable: product.is_available !== false,
      isFeatured: product.is_featured === true,
    });

    setSelectedImageFile(null);
    setImagePreviewUrl(product.image_url ?? null);
    setRemoveImage(false);
    setShowAddForm(true);
    setProductError("");
    setProductMessage("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const deleteProduct = async (product) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${product.name}"?`
    );

    if (!confirmed) return;

    setProductError("");
    setProductMessage("");
    setDeletingId(product.id);

    try {
      const { data, error } = await supabase
        .from("products")
        .delete()
        .eq("id", product.id)
        .select("id")
        .maybeSingle();

      if (error) {
        setProductError(error.message);
      } else if (!data) {
        setProductError(
          "Product was not deleted. It may no longer exist, or Supabase Row Level Security may block this admin account."
        );
      } else {
        setProducts((previous) =>
          previous.filter((item) => item.id !== product.id)
        );

        let cleanupWarning = "";
        const imagePath = getProductImagePath(product.image_url);

        if (imagePath) {
          try {
            const { error: cleanupError } = await supabase.storage
              .from("product-images")
              .remove([imagePath]);
            if (cleanupError) {
              cleanupWarning = ` The product image could not be removed: ${cleanupError.message}`;
            }
          } catch (cleanupError) {
            cleanupWarning = ` The product image could not be removed: ${
              cleanupError instanceof Error
                ? cleanupError.message
                : "Unknown storage error."
            }`;
          }
        }

        setProductMessage(`${product.name} deleted successfully!${cleanupWarning}`);
      }
    } catch (error) {
      setProductError(
        error instanceof Error ? error.message : "Unable to delete the product."
      );
    } finally {
      setDeletingId(null);
    }
  };

  // UPDATE STOCK
  const updateStock = async (product) => {
    const enteredStock = window.prompt(
      `Enter new stock quantity for ${product.name}:`,
      String(product.stock_quantity ?? product.stock ?? 0)
    );

    if (enteredStock === null) return;

    const quantity = Number(enteredStock);

    if (
      enteredStock.trim() === "" ||
      !Number.isFinite(quantity) ||
      quantity < 0
    ) {
      alert("Please enter a valid stock quantity.");
      return;
    }

    setProductError("");
    setProductMessage("");

    try {
      const { data, error } = await supabase
        .from("products")
        .update({ stock: quantity, stock_quantity: quantity })
        .eq("id", product.id)
        .select()
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        throw new Error(
          "Stock was not updated. The product may no longer exist or this admin account may not have permission."
        );
      }

      setProducts((previous) =>
        previous.map((item) => (item.id === product.id ? data : item))
      );

      setProductMessage("Stock updated successfully!");
    } catch (error) {
      setProductError(
        error instanceof Error ? error.message : "Unable to update stock."
      );
    }
  };

  // FORMATTING
  const money = (amount) =>
    "₹" + Number(amount || 0).toLocaleString("en-IN");

  const productCategories = [
    ...new Set(products.map((product) => product.category).filter(Boolean)),
  ];
  const filteredProducts = products.filter(
    (product) =>
      (categoryFilter === "All" || product.category === categoryFilter) &&
      (product.name || "").toLowerCase().includes(search.toLowerCase())
  );

  const totalStock = products.reduce(
    (sum, product) =>
      sum + Number(product.stock_quantity ?? product.stock ?? 0),
    0
  );
  const allTimeSalesOrders = orders.filter((order) =>
    revenueOrderStatuses.has(order.status)
  );
  const allTimeSales = allTimeSalesOrders.reduce(
    (sum, order) => sum + Number(order.total_amount || 0),
    0
  );
  const customerMap = new Map();

  orders.forEach((order) => {
    const phone = String(order.customer_phone ?? "").trim();
    if (!phone) return;

    const orderTimestamp = new Date(order.created_at).getTime();
    const existingCustomer = customerMap.get(phone);
    const customer = existingCustomer ?? {
      phone,
      name: order.customer_name || "Customer",
      orderCount: 0,
      acceptedOrderValue: 0,
      lastOrderAt: order.created_at,
      lastOrderTimestamp: orderTimestamp,
      latestStatus: order.status,
    };

    customer.orderCount += 1;
    if (revenueOrderStatuses.has(order.status)) {
      customer.acceptedOrderValue += Number(order.total_amount || 0);
    }

    if (
      Number.isFinite(orderTimestamp) &&
      (!Number.isFinite(customer.lastOrderTimestamp) ||
        orderTimestamp >= customer.lastOrderTimestamp)
    ) {
      customer.name = order.customer_name || "Customer";
      customer.lastOrderAt = order.created_at;
      customer.lastOrderTimestamp = orderTimestamp;
      customer.latestStatus = order.status;
    }

    customerMap.set(phone, customer);
  });

  const customers = Array.from(customerMap.values()).sort(
    (left, right) => right.lastOrderTimestamp - left.lastOrderTimestamp
  );
  const normalizedCustomerSearch = customerSearch.trim().toLowerCase();
  const filteredCustomers = customers.filter(
    (customer) =>
      customer.name.toLowerCase().includes(normalizedCustomerSearch) ||
      customer.phone.includes(normalizedCustomerSearch)
  );
  const displayedOrders = ordersCustomerPhone
    ? orders.filter((order) => order.customer_phone === ordersCustomerPhone)
    : orders;
  const selectedCustomer = customers.find(
    (customer) => customer.phone === ordersCustomerPhone
  );

  let reportStart = null;
  if (salesPeriod !== "all") {
    reportStart = new Date();
    reportStart.setHours(0, 0, 0, 0);

    if (salesPeriod === "7d") {
      reportStart.setDate(reportStart.getDate() - 6);
    } else if (salesPeriod === "30d") {
      reportStart.setDate(reportStart.getDate() - 29);
    }
  }

  const reportOrders = orders.filter((order) => {
    const createdAt = new Date(order.created_at).getTime();
    return (
      Number.isFinite(createdAt) &&
      (!reportStart || createdAt >= reportStart.getTime())
    );
  });
  const reportSalesOrders = reportOrders.filter((order) =>
    revenueOrderStatuses.has(order.status)
  );
  const reportRevenue = reportSalesOrders.reduce(
    (sum, order) => sum + Number(order.total_amount || 0),
    0
  );
  const deliveredRevenue = reportSalesOrders
    .filter((order) => order.status === "Delivered")
    .reduce((sum, order) => sum + Number(order.total_amount || 0), 0);
  const averageOrderValue =
    reportSalesOrders.length > 0 ? reportRevenue / reportSalesOrders.length : 0;
  const reportStatusRows = orderStatuses.map((status) => {
    const matchingOrders = reportOrders.filter(
      (order) => order.status === status
    );
    const recognizedRevenue = revenueOrderStatuses.has(status)
      ? matchingOrders.reduce(
          (sum, order) => sum + Number(order.total_amount || 0),
          0
        )
      : 0;

    return {
      status,
      count: matchingOrders.length,
      revenue: recognizedRevenue,
    };
  });
  const salesByDay = new Map();
  const productSales = new Map();

  reportSalesOrders.forEach((order) => {
    const orderDate = new Date(order.created_at);
    const dayKey = [
      orderDate.getFullYear(),
      String(orderDate.getMonth() + 1).padStart(2, "0"),
      String(orderDate.getDate()).padStart(2, "0"),
    ].join("-");
    const day = salesByDay.get(dayKey) ?? { date: orderDate, count: 0, revenue: 0 };
    day.count += 1;
    day.revenue += Number(order.total_amount || 0);
    salesByDay.set(dayKey, day);

    (Array.isArray(order.items) ? order.items : []).forEach((item) => {
      if (!item || typeof item !== "object") return;

      const name = typeof item.name === "string" ? item.name : "Product";
      const quantity = Number(item.quantity) || 0;
      const lineTotal = Number(item.line_total);
      const revenue = Number.isFinite(lineTotal)
        ? lineTotal
        : (Number(item.unit_price) || 0) * quantity;
      const product = productSales.get(name) ?? { name, quantity: 0, revenue: 0 };
      product.quantity += quantity;
      product.revenue += revenue;
      productSales.set(name, product);
    });
  });

  const salesByDayRows = [...salesByDay.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .slice(0, 14);
  const topProducts = [...productSales.values()]
    .sort((left, right) => right.revenue - left.revenue)
    .slice(0, 8);

  // LOGIN LOADING
  if (authLoading) {
    return <div style={{ padding: "40px" }}>Checking admin login...</div>;
  }

  // LOGIN PAGE
  if (!session) {
    return (
      <div
        style={{
          maxWidth: "400px",
          margin: "90px auto",
          padding: "30px",
          borderRadius: "12px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
          background: "white",
        }}
      >
        <h2>✿ SRAVANI SWEETS</h2>
        <h3>Admin Login</h3>

        <form onSubmit={handleLogin}>
          <input
            type="email"
            placeholder="Admin email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={{
              width: "100%",
              padding: "12px",
              marginBottom: "12px",
            }}
          />

          <input
            type="password"
            placeholder="Admin password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{
              width: "100%",
              padding: "12px",
              marginBottom: "12px",
            }}
          />

          {authError && (
            <p style={{ color: "red" }}>{authError}</p>
          )}

          <button
            type="submit"
            style={{ width: "100%", padding: "12px" }}
          >
            Login
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="admin-app">

      {/* SIDEBAR */}
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <div className="admin-logo">✿</div>

          <div>
            <h2>SRAVANI</h2>
            <span>SWEETS ADMIN</span>
          </div>
        </div>

        <div className="sidebar-label">MAIN MENU</div>

        <nav className="admin-nav">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                type="button"
                key={item.name}
                className={
                  activePage === item.name
                    ? "admin-nav-item active"
                    : "admin-nav-item"
                }
                onClick={() => setActivePage(item.name)}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="shop-status">
            <span className="status-dot"></span>
            Shop Management
            <small>Admin workspace</small>
          </div>

          <button
            type="button"
            className="logout-button"
            onClick={handleLogout}
          >
            <LogOut size={17} />
            Logout
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <main className="admin-main">

        {/* HEADER */}
        <header className="admin-topbar">
          <div>
            <span className="topbar-date">
              SRAVANI SWEETS MANAGEMENT
            </span>
            <h1>{activePage}</h1>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="notification-button"
              aria-label="Notifications"
            >
              <Bell size={20} />
              <span></span>
            </button>

            <div className="admin-profile">
              <div className="profile-avatar">A</div>
              <div>
                <strong>Shop Admin</strong>
                <small>Administrator</small>
              </div>
            </div>
          </div>
        </header>

        {/* DASHBOARD */}
        {activePage === "Dashboard" && (
          <>
            <section className="welcome-banner">
              <div>
                <span>WELCOME BACK!</span>
                <h2>Manage your sweetness business.</h2>
                <p>
                  Here's what's happening at Sravani Sweets today.
                </p>
              </div>
              <div className="welcome-icon">🍬</div>
            </section>

            <section className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon purple">
                  <IndianRupee />
                </div>
                <span>Accepted Order Value</span>
                <h2>{loadingOrders ? "Loading..." : money(allTimeSales)}</h2>
                <small>Confirmed onward; excludes pending and cancelled</small>
              </div>

              <div className="stat-card">
                <div className="stat-icon orange">
                  <ShoppingBag />
                </div>
                <span>Total Orders</span>
                <h2>{loadingOrders ? "Loading..." : orders.length}</h2>
                <small>Customer orders</small>
              </div>

              <div className="stat-card">
                <div className="stat-icon green">
                  <Package />
                </div>
                <span>Products</span>
                <h2>{products.length}</h2>
                <small>Database products</small>
              </div>

              <div className="stat-card">
                <div className="stat-icon blue">
                  <ClipboardList />
                </div>
                <span>Stock Quantity</span>
                <h2>{totalStock} kg</h2>
                <small>Current stock</small>
              </div>
            </section>

            <section className="admin-content-grid">
              <div className="admin-panel recent-panel">
                <div className="panel-heading">
                  <div>
                    <h3>Recent Orders</h3>
                    <p>Latest customer requests</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActivePage("Orders")}
                  >
                    View All →
                  </button>
                </div>

                <div className="order-list">
                  {orders.slice(0, 4).map((order) => (
                    <div className="order-row" key={order.id}>
                      <div className="order-symbol">🛍️</div>

                      <div className="order-details">
                        <strong>{order.customer_name}</strong>
                        <small>
                          {order.order_number} ·{" "}
                          {(order.items ?? [])
                            .map((item) => `${item.name} × ${item.quantity} kg`)
                            .join(", ")}
                        </small>
                      </div>

                      <div className="order-right">
                        <strong>{money(order.total_amount)}</strong>
                        <span className={`status ${order.status.toLowerCase()}`}>
                          {order.status}
                        </span>
                      </div>
                    </div>
                  ))}
                  {orders.length === 0 && (
                    <p className="orders-empty">No customer orders yet.</p>
                  )}
                </div>
              </div>

              <div className="admin-panel quick-panel">
                <h3>Quick Actions</h3>
                <p>Manage your shop easily</p>

                <button
                  type="button"
                  onClick={() => {
                    setActivePage("Products");
                    resetForm();
                    setShowAddForm(true);
                  }}
                >
                  <Plus size={17} />
                  Add New Sweet
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage("Orders")}
                >
                  <ClipboardList size={17} />
                  Manage Orders
                </button>

                <button
                  type="button"
                  onClick={() => setActivePage("Inventory")}
                >
                  <Package size={17} />
                  Check Inventory
                </button>
              </div>
            </section>
          </>
        )}

        {/* PRODUCTS PAGE */}
        {activePage === "Products" && (
          <section className="admin-panel full-panel">

            <div className="panel-heading">
              <div>
                <h3>Product Management</h3>
                <p>Manage your sweets catalogue</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (showAddForm) {
                    resetForm();
                  } else {
                    setProductError("");
                    setProductMessage("");
                    resetForm();
                    setShowAddForm(true);
                  }
                }}
              >
                {showAddForm ? <X size={16} /> : <Plus size={16} />}
                {showAddForm ? "Close Form" : "Add Product"}
              </button>
            </div>

            {/* SUCCESS AND ERROR MESSAGES */}
            {productError && (
              <div className="product-alert error-alert">
                <AlertTriangle size={18} />
                {productError}
              </div>
            )}

            {productMessage && (
              <div className="product-alert success-alert">
                <CheckCircle size={18} />
                {productMessage}
              </div>
            )}

            {/* ADD / EDIT FORM */}
            {showAddForm && (
              <form className="product-form" onSubmit={saveProduct}>
                <h3>
                  {editingProduct ? "Edit Product" : "Add New Product"}
                </h3>

                <label className="product-form-field">
                  Product name
                  <input
                    type="text"
                    maxLength="160"
                    value={newProduct.name}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        name: event.target.value,
                      })
                    }
                    required
                  />
                </label>

                <label className="product-form-field">
                  Category
                  <input
                    type="text"
                    list="product-categories"
                    maxLength="100"
                    value={newProduct.category}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        category: event.target.value,
                      })
                    }
                    required
                  />
                  <datalist id="product-categories">
                    {[
                      "Traditional Sweets",
                      "Premium Sweets",
                      "Laddu",
                      "Milk Sweets",
                      ...productCategories,
                    ]
                      .filter((category, index, list) => list.indexOf(category) === index)
                      .map((category) => (
                        <option key={category} value={category} />
                      ))}
                  </datalist>
                </label>

                <div className="product-form-field image-field">
                  <span>Product image</span>
                  {imagePreviewUrl && (
                    <img
                      className="product-image-preview"
                      src={imagePreviewUrl}
                      alt={`${newProduct.name || "Product"} preview`}
                    />
                  )}
                  <label className="image-upload-button">
                    {imagePreviewUrl ? "Choose a different image" : "Choose image"}
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      onChange={chooseProductImage}
                    />
                  </label>
                  {imagePreviewUrl && (
                    <button
                      type="button"
                      className="remove-image-button"
                      onClick={() => {
                        setSelectedImageFile(null);
                        setImagePreviewUrl(null);
                        setRemoveImage(true);
                      }}
                    >
                      Remove image
                    </button>
                  )}
                  <small>JPG, PNG, or WEBP; maximum 10 MB.</small>
                </div>

                <label className="product-form-field">
                  Description
                  <textarea
                    rows="3"
                    maxLength="1000"
                    value={newProduct.description}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        description: event.target.value,
                      })
                    }
                  />
                </label>

                <label className="product-form-field">
                  Price (₹ per kg)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProduct.price}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        price: event.target.value,
                      })
                    }
                    required
                  />
                </label>

                <label className="product-form-field">
                  Discount price (optional)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProduct.discountPrice}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        discountPrice: event.target.value,
                      })
                    }
                  />
                </label>

                <label className="product-form-field">
                  Stock quantity (kg)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProduct.stock}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        stock: event.target.value,
                      })
                    }
                    required
                  />
                </label>

                <label className="product-form-field">
                  Availability
                  <select
                    value={newProduct.isAvailable ? "available" : "unavailable"}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        isAvailable: event.target.value === "available",
                      })
                    }
                  >
                    <option value="available">Available</option>
                    <option value="unavailable">Out of Stock</option>
                  </select>
                </label>

                <label className="product-form-field">
                  Featured product
                  <select
                    value={newProduct.isFeatured ? "yes" : "no"}
                    onChange={(event) =>
                      setNewProduct({
                        ...newProduct,
                        isFeatured: event.target.value === "yes",
                      })
                    }
                  >
                    <option value="no">No</option>
                    <option value="yes">Yes</option>
                  </select>
                </label>

                <div className="product-form-actions">
                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="save-product-btn"
                  >
                    {savingProduct
                      ? "Saving..."
                      : editingProduct
                        ? "Update Product"
                        : "Save Product"}
                  </button>

                  <button
                    type="button"
                    className="cancel-product-btn"
                    onClick={resetForm}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="product-filters">
              <div className="table-search">
                <Search size={18} />
                <input
                  type="text"
                  placeholder="Search sweets..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                aria-label="Filter products by category"
              >
                <option value="All">All categories</option>
                {productCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            {loadingProducts ? (
              <p>Loading products...</p>
            ) : (
              <div className="table-scroll">
                <table
                  className="admin-table products-table"
                  style={{
                    width: "100%",
                    minWidth: "1050px",
                    borderCollapse: "collapse",
                  }}
                >
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Price / kg</th>
                      <th>Stock (kg)</th>
                      <th>Availability</th>
                      <th style={{ minWidth: "260px" }}>
                        Actions
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredProducts.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <div className="admin-product-summary">
                            {product.image_url ? (
                              <img src={product.image_url} alt="" />
                            ) : (
                              <span aria-hidden="true">🍬</span>
                            )}
                            <div>
                              <strong>{product.name}</strong>
                              {product.is_featured && (
                                <small className="featured-label">Featured</small>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>{product.category}</td>

                        <td>
                          <strong>{money(product.price)}</strong>
                          {product.discount_price != null && (
                            <small className="discount-label">
                              Sale: {money(product.discount_price)}
                            </small>
                          )}
                        </td>

                        <td>
                          {Number(product.stock_quantity ?? product.stock ?? 0)} kg
                        </td>

                        <td>
                          <span
                            className={
                              product.is_available
                                ? "availability-label in-stock"
                                : "availability-label out-of-stock"
                            }
                          >
                            {product.is_available ? "Available" : "Out of Stock"}
                          </span>
                        </td>

                        <td>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                              flexWrap: "nowrap",
                            }}
                          >
                            <button
                              type="button"
                              title="Edit product"
                              onClick={() => startEditing(product)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "9px 11px",
                                border: "none",
                                borderRadius: "7px",
                                background: "#e8efff",
                                color: "#315da8",
                                fontWeight: "600",
                                cursor: "pointer",
                              }}
                            >
                              <Pencil size={15} />
                              Edit
                            </button>

                            <button
                              type="button"
                              title="Update stock"
                              onClick={() => updateStock(product)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "9px 11px",
                                border: "none",
                                borderRadius: "7px",
                                background: "#e5f3e9",
                                color: "#287347",
                                fontWeight: "600",
                                cursor: "pointer",
                              }}
                            >
                              <Package size={15} />
                              Stock
                            </button>

                            <button
                              type="button"
                              title="Delete product"
                              disabled={deletingId === product.id}
                              onClick={() => deleteProduct(product)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "9px 11px",
                                border: "none",
                                borderRadius: "7px",
                                background: "#fbe6e8",
                                color: "#b42335",
                                fontWeight: "600",
                                cursor: "pointer",
                                opacity: deletingId === product.id ? 0.5 : 1,
                              }}
                            >
                              <Trash2 size={15} />
                              {deletingId === product.id
                                ? "Deleting..."
                                : "Delete"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}

                    {filteredProducts.length === 0 && (
                      <tr>
                        <td
                          colSpan="6"
                          style={{
                            textAlign: "center",
                            padding: "25px",
                          }}
                        >
                          No products found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* REFRESH */}
            <button
              type="button"
              className="refresh-products-btn"
              onClick={loadProducts}
              disabled={loadingProducts}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                marginTop: "18px",
                padding: "11px 17px",
                border: "none",
                borderRadius: "7px",
                background: "#64263c",
                color: "white",
                cursor: "pointer",
                fontWeight: "600",
              }}
            >
              <RefreshCw size={16} />
              {loadingProducts ? "Refreshing..." : "Refresh Products"}
            </button>
          </section>
        )}

        {/* ORDERS */}
        {activePage === "Orders" && (
          <section className="admin-panel full-panel">
            <div className="panel-heading">
              <div>
                <h3>Order Management</h3>
                <p>
                  {ordersCustomerPhone
                    ? `Orders for ${selectedCustomer?.name ?? ordersCustomerPhone} (${ordersCustomerPhone})`
                    : "Review customer requests and update their status"}
                </p>
              </div>
              <div className="customer-order-actions">
                {ordersCustomerPhone && (
                  <button
                    type="button"
                    onClick={() => setOrdersCustomerPhone("")}
                  >
                    Show All Orders
                  </button>
                )}
                <button
                  type="button"
                  onClick={loadOrders}
                  disabled={loadingOrders}
                >
                  <RefreshCw size={16} />
                  {loadingOrders ? "Refreshing..." : "Refresh Orders"}
                </button>
              </div>
            </div>

            {orderError && (
              <div className="product-alert error-alert" role="alert">
                <AlertTriangle size={18} />
                {orderError}
              </div>
            )}

            {orderMessage && (
              <div className="product-alert success-alert" role="status">
                <CheckCircle size={18} />
                {orderMessage}
              </div>
            )}

            {loadingOrders ? (
              <p>Loading orders...</p>
            ) : (
              <div className="table-scroll">
                <table className="admin-table orders-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer & Delivery</th>
                      <th>Items</th>
                      <th>Total</th>
                      <th>Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {displayedOrders.map((order) => (
                      <tr key={order.id}>
                        <td>
                          <strong>{order.order_number}</strong>
                          <small>
                            {new Date(order.created_at).toLocaleString()}
                          </small>
                        </td>
                        <td>
                          <strong>{order.customer_name}</strong>
                          <small>{order.customer_phone}</small>
                          <small>{order.delivery_address}</small>
                          {order.special_instructions && (
                            <small>
                              Instructions: {order.special_instructions}
                            </small>
                          )}
                        </td>
                        <td>
                          <ul className="order-items-list">
                            {(order.items ?? []).map((item, index) => (
                              <li key={`${order.id}-${index}`}>
                                {item.name} — {item.quantity} kg ×{" "}
                                {money(item.unit_price)}/kg ={" "}
                                {money(item.line_total)}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td>{money(order.total_amount)}</td>
                        <td>
                          <select
                            className="order-status-select"
                            value={order.status}
                            disabled={updatingOrderId === order.id}
                            onChange={(event) =>
                              updateOrderStatus(order, event.target.value)
                            }
                            aria-label={`Update status for ${order.order_number}`}
                          >
                            {orderStatuses.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}

                    {displayedOrders.length === 0 && (
                      <tr>
                        <td colSpan="5" className="orders-empty">
                          {ordersCustomerPhone
                            ? "No orders found for this customer."
                            : "No customer orders yet."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* INVENTORY */}
        {activePage === "Inventory" && (
          <section className="admin-panel full-panel">
            <div className="panel-heading">
              <div>
                <h3>Inventory Management</h3>
                <p>Monitor finished sweets stock</p>
              </div>

              <button
                type="button"
                onClick={() => setActivePage("Products")}
              >
                Manage Products
              </button>
            </div>

            {products.map((product) => (
              <div className="inventory-row" key={product.id}>
                <div>
                  <strong>{product.name}</strong>
                  <small>{product.category}</small>
                </div>

                <div
                  className={
                    Number(product.stock_quantity ?? product.stock ?? 0) <= 10
                      ? "low-stock"
                      : "good-stock"
                  }
                >
                  {Number(product.stock_quantity ?? product.stock ?? 0)} kg

                  {Number(product.stock_quantity ?? product.stock ?? 0) <= 10 && (
                    <small>Low stock</small>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => updateStock(product)}
                >
                  Update Stock
                </button>
              </div>
            ))}
          </section>
        )}

        {/* CUSTOMERS */}
        {activePage === "Customers" && (
          <section className="admin-panel full-panel">
            <div className="panel-heading">
              <div>
                <h3>Customer Management</h3>
                <p>
                  Customers are grouped by phone from saved orders. This
                  directory updates with new and changed orders.
                </p>
              </div>
              <div className="customer-order-actions">
                <span
                  className={`realtime-status ${ordersRealtimeStatus}`}
                  role="status"
                >
                  <span className="realtime-dot" />
                  {ordersRealtimeStatus === "live"
                    ? "Live updates"
                    : ordersRealtimeStatus === "connecting"
                      ? "Connecting..."
                      : "Live updates offline"}
                </span>
                <button
                  type="button"
                  onClick={loadOrders}
                  disabled={loadingOrders}
                >
                  <RefreshCw size={16} />
                  {loadingOrders ? "Refreshing..." : "Refresh Customers"}
                </button>
              </div>
            </div>

            {orderError && (
              <div className="product-alert error-alert" role="alert">
                <AlertTriangle size={18} />
                {orderError}
              </div>
            )}

            <div className="customer-summary">
              <div className="customer-summary-card">
                <span>Customers</span>
                <strong>{loadingOrders ? "Loading..." : customers.length}</strong>
              </div>
              <div className="customer-summary-card">
                <span>Total Orders</span>
                <strong>{loadingOrders ? "Loading..." : orders.length}</strong>
              </div>
              <div className="customer-summary-card">
                <span>Accepted Order Value</span>
                <strong>{loadingOrders ? "Loading..." : money(allTimeSales)}</strong>
              </div>
            </div>

            <div className="customer-toolbar">
              <label className="table-search">
                <Search size={18} />
                <input
                  type="search"
                  placeholder="Search customers by name or phone..."
                  value={customerSearch}
                  onChange={(event) => setCustomerSearch(event.target.value)}
                  aria-label="Search customers by name or phone"
                />
              </label>
              <span>
                Showing {filteredCustomers.length} of {customers.length}{" "}
                customers
              </span>
            </div>

            {loadingOrders ? (
              <p>Loading customers from saved orders...</p>
            ) : (
              <div className="table-scroll">
                <table className="admin-table customers-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Orders</th>
                      <th>Accepted Order Value</th>
                      <th>Last Order</th>
                      <th>Latest Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCustomers.map((customer) => (
                      <tr key={customer.phone}>
                        <td>
                          <strong>{customer.name}</strong>
                        </td>
                        <td>
                          <a
                            className="customer-phone"
                            href={`tel:${customer.phone}`}
                          >
                            {customer.phone}
                          </a>
                        </td>
                        <td>{customer.orderCount}</td>
                        <td>{money(customer.acceptedOrderValue)}</td>
                        <td>
                          {new Date(customer.lastOrderAt).toLocaleDateString(
                            "en-IN",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            }
                          )}
                        </td>
                        <td>
                          <span
                            className={`status ${customer.latestStatus.toLowerCase()}`}
                          >
                            {customer.latestStatus}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="action-btn customer-view-orders"
                            onClick={() => {
                              setOrdersCustomerPhone(customer.phone);
                              setActivePage("Orders");
                            }}
                          >
                            View Orders
                          </button>
                        </td>
                      </tr>
                    ))}

                    {filteredCustomers.length === 0 && (
                      <tr>
                        <td colSpan="7" className="orders-empty">
                          {customers.length === 0
                            ? "No customer records yet. Customers appear here after an order is saved."
                            : "No customers match your search."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <p className="customer-data-note">
              Customer records are derived from existing order details; this
              store does not currently have separate customer accounts or
              payment records.
            </p>
          </section>
        )}

        {/* SALES REPORTS */}
        {activePage === "Sales Reports" && (
          <section className="admin-panel full-panel sales-report">
            <div className="panel-heading sales-report-heading">
              <div>
                <h3>Sales Reports</h3>
                <p>Order values calculated from saved customer orders</p>
              </div>
              <div className="sales-report-controls">
                <span
                  className={`realtime-status ${ordersRealtimeStatus}`}
                  role="status"
                >
                  <span className="realtime-dot" />
                  {ordersRealtimeStatus === "live"
                    ? "Live updates"
                    : ordersRealtimeStatus === "connecting"
                      ? "Connecting..."
                      : "Live updates offline"}
                </span>
                <label>
                  Report period
                  <select
                    value={salesPeriod}
                    onChange={(event) => setSalesPeriod(event.target.value)}
                  >
                    {salesPeriods.map((period) => (
                      <option key={period.value} value={period.value}>
                        {period.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={loadOrders}
                  disabled={loadingOrders}
                >
                  <RefreshCw size={16} />
                  {loadingOrders ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>

            {orderError && (
              <div className="product-alert error-alert" role="alert">
                <AlertTriangle size={18} />
                {orderError}
              </div>
            )}

            <p className="sales-report-note">
              Accepted order value includes Confirmed, Processing, Shipped, and Delivered
              orders. Pending and Cancelled orders are excluded. These are
              order values, not verified payments; payment processing is not
              connected to this store.
              {ordersLastUpdated &&
                ` Last synced ${new Date(ordersLastUpdated).toLocaleTimeString()}.`}
            </p>

            {loadingOrders ? (
              <p>Loading sales data...</p>
            ) : (
              <>
                <section className="stats-grid sales-summary-grid">
                  <div className="stat-card">
                    <div className="stat-icon purple">
                      <IndianRupee />
                    </div>
                    <span>Accepted Order Value</span>
                    <h2>{money(reportRevenue)}</h2>
                    <small>{salesPeriods.find((item) => item.value === salesPeriod)?.label}</small>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon orange">
                      <ShoppingBag />
                    </div>
                    <span>Accepted Orders</span>
                    <h2>{reportSalesOrders.length}</h2>
                    <small>Excludes pending and cancelled</small>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon green">
                      <CheckCircle />
                    </div>
                    <span>Delivered Order Value</span>
                    <h2>{money(deliveredRevenue)}</h2>
                    <small>Delivered orders only</small>
                  </div>
                  <div className="stat-card">
                    <div className="stat-icon blue">
                      <TrendingUp />
                    </div>
                    <span>Average Order Value</span>
                    <h2>{money(averageOrderValue)}</h2>
                    <small>Accepted orders in this period</small>
                  </div>
                </section>

                <div className="sales-report-grid">
                  <section className="sales-report-section">
                    <h4>Order value by day</h4>
                    <div className="table-scroll">
                      <table className="admin-table sales-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Accepted orders</th>
                            <th>Order value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {salesByDayRows.map(([date, summary]) => (
                            <tr key={date}>
                              <td>{summary.date.toLocaleDateString()}</td>
                              <td>{summary.count}</td>
                              <td>{money(summary.revenue)}</td>
                            </tr>
                          ))}
                          {salesByDayRows.length === 0 && (
                            <tr>
                              <td colSpan="3" className="orders-empty">
                                No accepted sales in this period.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="sales-report-section">
                    <h4>Orders by status</h4>
                    <div className="table-scroll">
                      <table className="admin-table sales-table">
                        <thead>
                          <tr>
                            <th>Status</th>
                            <th>Orders</th>
                            <th>Order value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportStatusRows.map((row) => (
                            <tr key={row.status}>
                              <td>{row.status}</td>
                              <td>{row.count}</td>
                              <td>
                                {revenueOrderStatuses.has(row.status)
                                  ? money(row.revenue)
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="sales-report-section">
                    <h4>Top sweets by accepted orders</h4>
                    <div className="table-scroll">
                      <table className="admin-table sales-table">
                        <thead>
                          <tr>
                            <th>Product</th>
                            <th>Quantity (kg)</th>
                            <th>Order value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {topProducts.map((product) => (
                            <tr key={product.name}>
                              <td>{product.name}</td>
                              <td>{product.quantity.toLocaleString("en-IN")}</td>
                              <td>{money(product.revenue)}</td>
                            </tr>
                          ))}
                          {topProducts.length === 0 && (
                            <tr>
                              <td colSpan="3" className="orders-empty">
                                No product sales in this period.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              </>
            )}
          </section>
        )}

        <footer className="admin-footer">
          Sravani Sweets · Admin Management System
        </footer>
      </main>
    </div>
  );
}

export default Admin;
