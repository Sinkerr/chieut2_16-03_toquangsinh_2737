var express = require('express');
var router = express.Router();
let { checkLogin, checkRole } = require('../utils/authHandler.js')
let reservationModel = require('../schemas/reservations')
let productModel = require('../schemas/products')
let cartModel = require('../schemas/cart')

// GET all reservations of user
router.get('/', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let userReservation = await reservationModel.findOne({
            user: userId
        }).populate('items.product', 'title price slug');   
        res.send(userReservation)
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// POST add items to reservation
router.post('/add-items', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let { product, quantity } = req.body;
        
        // Find or create reservation for user
        let userReservation = await reservationModel.findOne({
            user: userId
        });
        
        if (!userReservation) {
            userReservation = new reservationModel({
                user: userId,
                items: [],
                totalAmount: 0,
                status: "actived"
            });
        }
        
        // Get product info
        let productInfo = await productModel.findById(product);
        if (!productInfo) {
            return res.status(404).send({
                message: "Product not found"
            })
        }
        
        // Check if product already in reservation
        let index = userReservation.items.findIndex(
            function (e) {
                return e.product.toString() == product;
            }
        )
        
        if (index < 0) {
            // Add new item
            userReservation.items.push({
                product: product,
                quantity: quantity,
                price: productInfo.price,
                subtotal: productInfo.price * quantity
            });
        } else {
            // Update quantity if already exists
            userReservation.items[index].quantity += quantity;
            userReservation.items[index].subtotal = userReservation.items[index].price * userReservation.items[index].quantity;
        }
        
        // Calculate total amount
        userReservation.totalAmount = userReservation.items.reduce((sum, item) => sum + item.subtotal, 0);
        
        // Set expiration time (7 days from now)
        userReservation.ExpiredAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        
        await userReservation.save();
        res.send(userReservation);
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// POST decrease items from reservation
router.post('/decrease-items', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let { product, quantity } = req.body;
        
        let userReservation = await reservationModel.findOne({
            user: userId
        });
        
        if (!userReservation) {
            return res.status(404).send({
                message: "Reservation not found"
            })
        }
        
        let index = userReservation.items.findIndex(
            function (e) {
                return e.product.toString() == product;
            }
        )
        
        if (index < 0) {
            return res.status(404).send({
                message: "Product not found in reservation"
            })
        } else {
            if (userReservation.items[index].quantity > quantity) {
                userReservation.items[index].quantity -= quantity;
                userReservation.items[index].subtotal = userReservation.items[index].price * userReservation.items[index].quantity;
            } else {
                if (userReservation.items[index].quantity == quantity) {
                    userReservation.items.splice(index, 1);
                }
            }
        }
        
        // Calculate total amount
        userReservation.totalAmount = userReservation.items.reduce((sum, item) => sum + item.subtotal, 0);
        
        await userReservation.save();
        res.send(userReservation);
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// POST cancel reservation - TODO: implement in transaction
router.post('/cancel', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        
        let userReservation = await reservationModel.findOne({
            user: userId
        });
        
        if (!userReservation) {
            return res.status(404).send({
                message: "Reservation not found"
            })
        }
        
        userReservation.status = "cancelled";
        await userReservation.save();
        res.send(userReservation);
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// GET one reservation by ID
router.get('/:id', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let reservationId = req.params.id;
        
        let userReservation = await reservationModel.findOne({
            _id: reservationId,
            user: userId
        }).populate('items.product', 'title price slug description');
        
        if (!userReservation) {
            return res.status(404).send({
                message: "Reservation not found"
            })
        }
        
        res.send(userReservation);
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// POST reserve items (list of products with quantities)
router.post('/reserveItems/', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let { items } = req.body; // items: [{product, quantity}, ...]
        
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).send({
                message: "Invalid items format. Expected: {items: [{product, quantity}, ...]}"
            })
        }
        
        // Find or create reservation for user
        let userReservation = await reservationModel.findOne({
            user: userId
        });
        
        if (!userReservation) {
            userReservation = new reservationModel({
                user: userId,
                items: [],
                totalAmount: 0,
                status: "actived"
            });
        }
        
        // Process each item
        for (let itemData of items) {
            let { product, quantity } = itemData;
            
            if (!product || !quantity || quantity <= 0) {
                return res.status(400).send({
                    message: "Each item must have product ID and positive quantity"
                })
            }
            
            // Get product info
            let productInfo = await productModel.findById(product);
            if (!productInfo) {
                return res.status(404).send({
                    message: `Product ${product} not found`
                })
            }
            
            // Check if product already in reservation
            let index = userReservation.items.findIndex(
                function (e) {
                    return e.product.toString() == product;
                }
            )
            
            if (index < 0) {
                // Add new item
                userReservation.items.push({
                    product: product,
                    quantity: quantity,
                    price: productInfo.price,
                    subtotal: productInfo.price * quantity
                });
            } else {
                // Update quantity if already exists
                userReservation.items[index].quantity += quantity;
                userReservation.items[index].subtotal = userReservation.items[index].price * userReservation.items[index].quantity;
            }
        }
        
        // Calculate total amount
        userReservation.totalAmount = userReservation.items.reduce((sum, item) => sum + item.subtotal, 0);
        
        // Set expiration time (7 days from now)
        userReservation.ExpiredAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        
        await userReservation.save();
        res.send(userReservation);
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// POST reserve all items from cart
router.post('/reserveACart/', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        
        // Get user's cart
        let userCart = await cartModel.findOne({
            user: userId
        });
        
        if (!userCart || userCart.items.length === 0) {
            return res.status(400).send({
                message: "Cart is empty"
            })
        }
        
        // Find or create reservation for user
        let userReservation = await reservationModel.findOne({
            user: userId
        });
        
        if (!userReservation) {
            userReservation = new reservationModel({
                user: userId,
                items: [],
                totalAmount: 0,
                status: "actived"
            });
        }
        
        // Move items from cart to reservation
        for (let cartItem of userCart.items) {
            let product = cartItem.product;
            let quantity = cartItem.quantity;
            
            // Get product info
            let productInfo = await productModel.findById(product);
            if (!productInfo) {
                return res.status(404).send({
                    message: `Product ${product} not found`
                })
            }
            
            // Check if product already in reservation
            let index = userReservation.items.findIndex(
                function (e) {
                    return e.product.toString() == product;
                }
            )
            
            if (index < 0) {
                // Add new item
                userReservation.items.push({
                    product: product,
                    quantity: quantity,
                    price: productInfo.price,
                    subtotal: productInfo.price * quantity
                });
            } else {
                // Update quantity if already exists
                userReservation.items[index].quantity += quantity;
                userReservation.items[index].subtotal = userReservation.items[index].price * userReservation.items[index].quantity;
            }
        }
        
        // Calculate total amount
        userReservation.totalAmount = userReservation.items.reduce((sum, item) => sum + item.subtotal, 0);
        
        // Set expiration time (7 days from now)
        userReservation.ExpiredAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        
        await userReservation.save();
        
        // Clear cart items
        userCart.items = [];
        await userCart.save();
        
        res.send({
            message: "Cart items reserved successfully",
            reservation: userReservation,
            clearedCart: userCart
        });
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

// POST cancel specific reservation (for transaction use) - TODO: implement in transaction
router.post('/cancelReserve/:id', checkLogin, async function (req, res, next) {
    try {
        let userId = req.userId;
        let reservationId = req.params.id;
        
        let userReservation = await reservationModel.findOne({
            _id: reservationId,
            user: userId
        });
        
        if (!userReservation) {
            return res.status(404).send({
                message: "Reservation not found"
            })
        }
        
        userReservation.status = "cancelled";
        await userReservation.save();
        res.send(userReservation);
    } catch (error) {
        res.status(500).send({
            message: error.message
        })
    }
})

module.exports = router;
